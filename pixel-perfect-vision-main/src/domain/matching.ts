import { distanceKm } from "./geo";
import type { AllocationMatch, AllocationPlan, Condition, Facility, InventoryLot, Priority, Rejection, Requirement } from "./types";

/**
 * Explainable allocation engine. Pure: no I/O, no clock, no randomness.
 * Mirrors backend/app/domain/matching.py — keep both in step.
 */
export const CONDITION_RANK: Record<Condition, number> = { POOR: 0, FAIR: 1, GOOD: 2, NEW: 3 };
export const PRIORITY_WEIGHT: Record<Priority, number> = { CRITICAL: 1, HIGH: 0.75, MEDIUM: 0.5, LOW: 0.25 };
export const DEFAULT_WEIGHTS = { urgency: 0.35, proximity: 0.25, expiry: 0.15, coverage: 0.25 };
export type Weights = typeof DEFAULT_WEIGHTS;

export interface MatchContext {
  now: Date;
  facilities: Map<string, Facility>;
  maxTransferKm: number;
}

export interface ConstraintFailure {
  code: string;
  reason: string;
}

/** Hard constraints. Any failure rejects the pair outright; nothing here lowers a score. */
export function checkHardConstraints(lot: InventoryLot, req: Requirement, ctx: MatchContext): ConstraintFailure[] {
  const failures: ConstraintFailure[] = [];
  const fail = (code: string, reason: string) => failures.push({ code, reason });

  if (lot.resourceId !== req.resourceId) fail("RESOURCE_MISMATCH", `Lot holds ${lot.resourceName}, requirement is for ${req.resourceName}.`);
  if (lot.organizationId !== req.organizationId) fail("SOURCE_NOT_AUTHORIZED", "Source lot belongs to another organization.");
  if (lot.facilityId === req.facilityId) fail("SAME_FACILITY", "Stock is already at the requesting facility.");

  for (const [key, wanted] of Object.entries(req.requiredAttributes)) {
    if (!wanted) continue;
    const actual = lot.attributes[key];
    if (!actual || actual.trim().toLowerCase() !== wanted.trim().toLowerCase()) {
      fail("ATTRIBUTE_MISMATCH", `Requires ${key} "${wanted}", lot has ${actual ? `"${actual}"` : "no value"}.`);
    }
  }
  if (CONDITION_RANK[lot.condition] < CONDITION_RANK[req.minCondition]) {
    fail("CONDITION_BELOW_MINIMUM", `Condition ${lot.condition} is below the accepted minimum ${req.minCondition}.`);
  }
  if (lot.expiryAt && new Date(lot.expiryAt).getTime() <= ctx.now.getTime()) {
    fail("EXPIRED", `Lot expired on ${lot.expiryAt.slice(0, 10)}.`);
  }
  if (lot.attributes["packaging"] === "Damaged") fail("PACKAGING_DAMAGED", "Packaging is recorded as damaged.");
  if (lot.trackingType === "REUSABLE_ASSET" && (lot.inspectionStatus === "FAILED" || lot.maintenanceStatus === "NEEDS_REPAIR")) {
    fail("ASSET_NOT_SERVICEABLE", "Asset failed inspection or needs repair.");
  }
  if (lot.availableQuantity <= 0) fail("INSUFFICIENT_STOCK", "No unreserved quantity is available in this lot.");

  const source = ctx.facilities.get(lot.facilityId);
  const dest = ctx.facilities.get(req.facilityId);
  if (!source || !dest) {
    fail("TRANSFER_NOT_FEASIBLE", "Source or destination facility is unknown.");
  } else {
    if (dest.operationalStatus === "TEMPORARILY_CLOSED") fail("DESTINATION_NOT_ELIGIBLE", `${dest.name} is temporarily closed.`);
    if (source.operationalStatus === "TEMPORARILY_CLOSED") fail("TRANSFER_NOT_FEASIBLE", `${source.name} is closed, so stock cannot be collected.`);
    const d = distanceKm(source, dest);
    if (d > ctx.maxTransferKm) fail("TRANSFER_NOT_FEASIBLE", `Distance ${d.toFixed(1)} km exceeds the ${ctx.maxTransferKm} km transfer limit.`);
  }
  return failures;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const DAY = 86_400_000;

export function scorePair(lot: InventoryLot, req: Requirement, ctx: MatchContext, weights: Weights = DEFAULT_WEIGHTS) {
  const source = ctx.facilities.get(lot.facilityId);
  const dest = ctx.facilities.get(req.facilityId);
  const km = source && dest ? distanceKm(source, dest) : ctx.maxTransferKm;
  const dueInDays = (new Date(req.neededBy).getTime() - ctx.now.getTime()) / DAY;
  const deadline = clamp01(1 - (dueInDays - 1) / 6); // 1 when due within a day, 0 at a week or more
  const urgency = 0.7 * PRIORITY_WEIGHT[req.priority] + 0.3 * deadline;
  const proximity = clamp01(1 - km / ctx.maxTransferKm);
  let expiry = 0;
  if (lot.expiryAt) {
    const days = (new Date(lot.expiryAt).getTime() - ctx.now.getTime()) / DAY;
    expiry = clamp01(1 - (days - 7) / 83); // 1 within a week, 0 at 90 days or more
  }
  const need = Math.max(0, req.remainingQuantity - req.pledgedQuantity);
  const coverage = need > 0 ? clamp01(Math.min(lot.availableQuantity, need) / need) : 0;
  const factors = { urgency, proximity, expiry, coverage };
  const score =
    weights.urgency * urgency + weights.proximity * proximity + weights.expiry * expiry + weights.coverage * coverage;
  return { score: Math.round(score * 1000) / 1000, factors, km: Math.round(km * 10) / 10 };
}

function explain(lot: InventoryLot, req: Requirement, km: number, f: AllocationMatch["factors"]): string[] {
  const reasons = [`Same resource: ${lot.resourceName}.`];
  const attrs = Object.entries(req.requiredAttributes).filter(([, v]) => v);
  if (attrs.length) reasons.push(`Required attributes match (${attrs.map(([k, v]) => `${k} ${v}`).join(", ")}).`);
  reasons.push(`Condition ${lot.condition} meets the minimum ${req.minCondition}.`);
  if (lot.expiryAt) reasons.push(`Not expired (expires ${lot.expiryAt.slice(0, 10)})${f.expiry > 0.5 ? "; prioritised because it expires soon" : ""}.`);
  reasons.push(`${km.toFixed(1)} km from source to destination.`);
  reasons.push(`${req.priority} priority, needed by ${req.neededBy.slice(0, 10)}.`);
  return reasons;
}

/**
 * Greedy baseline with deterministic tie-breaking.
 * 1. Build every feasible (requirement, lot) pair; record why the rest were rejected.
 * 2. Score once against the starting quantities.
 * 3. Take pairs best-first, assigning min(lot left, need left).
 * Not globally optimal: a later pair is never revisited once stock is assigned.
 */
export function generatePlan(
  requirements: Requirement[],
  lots: InventoryLot[],
  ctx: MatchContext,
  planId: string,
  weights: Weights = DEFAULT_WEIGHTS,
): AllocationPlan {
  const open = requirements.filter(
    (r) => (r.status === "OPEN" || r.status === "PARTIALLY_FULFILLED") && r.remainingQuantity - r.pledgedQuantity > 0,
  );
  const rejections: Rejection[] = [];
  const candidates: { lot: InventoryLot; req: Requirement; score: number; factors: AllocationMatch["factors"]; km: number }[] = [];

  for (const req of open) {
    for (const lot of lots) {
      if (lot.resourceId !== req.resourceId) continue; // other resources are not candidates at all
      const failures = checkHardConstraints(lot, req, ctx);
      if (failures.length) {
        for (const f of failures) rejections.push({ requirementId: req.requirementId, lotId: lot.lotId, code: f.code, reason: f.reason });
        continue;
      }
      candidates.push({ lot, req, ...scorePair(lot, req, ctx, weights) });
    }
  }

  candidates.sort(
    (a, b) =>
      b.score - a.score ||
      a.req.neededBy.localeCompare(b.req.neededBy) ||
      a.req.requirementId.localeCompare(b.req.requirementId) ||
      a.lot.lotId.localeCompare(b.lot.lotId),
  );

  const lotLeft = new Map(lots.map((l) => [l.lotId, l.availableQuantity]));
  const needLeft = new Map(open.map((r) => [r.requirementId, r.remainingQuantity - r.pledgedQuantity]));
  const matches: AllocationMatch[] = [];

  for (const c of candidates) {
    const stock = lotLeft.get(c.lot.lotId) ?? 0;
    const need = needLeft.get(c.req.requirementId) ?? 0;
    const quantity = Math.min(stock, need);
    if (quantity <= 0) continue;
    lotLeft.set(c.lot.lotId, stock - quantity);
    needLeft.set(c.req.requirementId, need - quantity);
    matches.push({
      matchId: `${planId}-M${String(matches.length + 1).padStart(2, "0")}`,
      requirementId: c.req.requirementId,
      lotId: c.lot.lotId,
      sourceFacilityId: c.lot.facilityId,
      destinationFacilityId: c.req.facilityId,
      resourceName: c.lot.resourceName,
      unit: c.lot.unit,
      quantity,
      requestedQuantity: c.req.remainingQuantity - c.req.pledgedQuantity,
      availableQuantity: c.lot.availableQuantity,
      priority: c.req.priority,
      distanceKm: c.km,
      score: c.score,
      factors: c.factors,
      reasons: explain(c.lot, c.req, c.km, c.factors),
      lotVersion: c.lot.version,
      requirementVersion: c.req.version,
    });
  }

  const unmet = open
    .map((r) => ({ r, remaining: needLeft.get(r.requirementId) ?? 0 }))
    .filter((x) => x.remaining > 0)
    .map(({ r, remaining }) => {
      const hadCandidate = candidates.some((c) => c.req.requirementId === r.requirementId);
      const hadRejection = rejections.some((x) => x.requirementId === r.requirementId);
      const reason = hadCandidate
        ? "Suitable stock exists but not enough to cover the full quantity."
        : hadRejection
          ? "Stock of this resource exists but none passed the hard constraints."
          : "No stock of this resource is registered in the network.";
      return { requirementId: r.requirementId, remaining, reason };
    });

  return {
    planId,
    generatedAt: ctx.now.toISOString(),
    algorithm: "greedy-best-first/v1 (deterministic, not globally optimal)",
    weights,
    matches,
    rejections,
    unmet,
  };
}
