import { describe, expect, it } from "vitest";
import { applyOccupancyEvent, availableBeds, reconcileStatus } from "@/domain/capacity";
import { CATALOGUE, CATEGORIES, resourceByName } from "@/domain/catalogue";
import { ApiError } from "@/domain/errors";
import { checkHardConstraints, generatePlan, type MatchContext } from "@/domain/matching";
import { recommendPlacement } from "@/domain/placement";
import { assertIncidentTransition, assertTransferTransition } from "@/domain/workflows";
import { buildSeed } from "@/services/mock/seed";

const NOW = new Date("2026-12-17T10:00:00Z");
const seed = () => buildSeed(NOW);
const ctx = (d = seed()): MatchContext => ({ now: NOW, facilities: new Map(d.facilities.map((f) => [f.facilityId, f])), maxTransferKm: 60 });
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof ApiError ? e.code : "OTHER";
  }
  return "NO_ERROR";
};

describe("capacity engine", () => {
  const c = { total: 10, occupied: 4, reserved: 1, outOfService: 1 };
  it("AVAILABLE = TOTAL - OCCUPIED - RESERVED - OUT_OF_SERVICE", () => {
    expect(availableBeds(c)).toBe(4);
  });
  it("never lets available capacity go negative", () => {
    expect(code(() => applyOccupancyEvent(c, "ADMISSION", 5))).toBe("INSUFFICIENT_CAPACITY");
    expect(code(() => applyOccupancyEvent(c, "RESERVATION", 5))).toBe("INSUFFICIENT_CAPACITY");
    expect(code(() => applyOccupancyEvent(c, "BEDS_OUT_OF_SERVICE", 5))).toBe("INSUFFICIENT_CAPACITY");
    expect(code(() => applyOccupancyEvent(c, "ADJUST_TOTAL", 5))).toBe("INSUFFICIENT_CAPACITY");
  });
  it("converts a reservation into occupancy without changing availability", () => {
    const next = applyOccupancyEvent(c, "RESERVATION_CONVERTED", 1);
    expect(next).toEqual({ total: 10, occupied: 5, reserved: 0, outOfService: 1 });
    expect(availableBeds(next)).toBe(4);
  });
  it("derives FULL from capacity and back", () => {
    expect(reconcileStatus("OPERATIONAL", applyOccupancyEvent(c, "ADMISSION", 4))).toBe("FULL");
    expect(reconcileStatus("FULL", c)).toBe("OPERATIONAL");
    expect(reconcileStatus("LIMITED", applyOccupancyEvent(c, "ADMISSION", 4))).toBe("LIMITED");
  });
});

describe("catalogue", () => {
  it("covers all eleven categories and tracks assets differently from consumables", () => {
    expect(CATEGORIES).toHaveLength(11);
    expect(new Set(CATALOGUE.map((r) => r.resourceId)).size).toBe(CATALOGUE.length);
    expect(resourceByName("Mattresses").trackingType).toBe("REUSABLE_ASSET");
    expect(resourceByName("Wheelchairs").trackingType).toBe("REUSABLE_ASSET");
    expect(resourceByName("Soap").trackingType).toBe("CONSUMABLE");
    expect(resourceByName("Rice").trackingType).toBe("CONSUMABLE");
  });
});

describe("hard constraints", () => {
  const d = seed();
  const lot = (facilityId: string, name: string, n = 0) => d.lots.filter((l) => l.facilityId === facilityId && l.resourceName === name)[n]!;
  const req = (id: string) => d.requirements.find((r) => r.requirementId === id)!;
  const codes = (l: ReturnType<typeof lot>, r: ReturnType<typeof req>) => checkHardConstraints(l, r, ctx(d)).map((f) => f.code);

  it("rejects a jacket in the wrong size instead of scoring it lower", () => {
    expect(codes(lot("FAC-0001", "Jackets"), req("REQ-0005"))).toContain("ATTRIBUTE_MISMATCH");
  });
  it("rejects a mattress below the accepted condition", () => {
    expect(codes(lot("FAC-0001", "Mattresses", 1), req("REQ-0004"))).toContain("CONDITION_BELOW_MINIMUM");
    expect(codes(lot("FAC-0001", "Mattresses", 0), req("REQ-0004"))).toEqual([]);
  });
  it("rejects expired food", () => {
    expect(codes(lot("FAC-0001", "Packaged foods"), req("REQ-0007"))).toContain("EXPIRED");
  });
  it("rejects stock from another organization", () => {
    expect(codes(lot("FAC-0001", "Hygiene kits"), req("REQ-0008"))).toContain("SOURCE_NOT_AUTHORIZED");
  });
  it("rejects a reusable asset that failed inspection", () => {
    const wheelchairNeed = { ...req("REQ-0004"), resourceId: resourceByName("Wheelchairs").resourceId, minCondition: "FAIR" as const };
    expect(codes(lot("FAC-0001", "Wheelchairs", 1), wheelchairNeed)).toContain("ASSET_NOT_SERVICEABLE");
  });
});

describe("allocation plan", () => {
  it("is deterministic and never allocates more than stock or need", () => {
    const d = seed();
    const a = generatePlan(d.requirements, d.lots, ctx(d), "PLN-T");
    const b = generatePlan(d.requirements, d.lots, ctx(d), "PLN-T");
    expect(a).toEqual(b);
    const perLot = new Map<string, number>();
    const perReq = new Map<string, number>();
    for (const m of a.matches) {
      perLot.set(m.lotId, (perLot.get(m.lotId) ?? 0) + m.quantity);
      perReq.set(m.requirementId, (perReq.get(m.requirementId) ?? 0) + m.quantity);
    }
    for (const [id, n] of perLot) expect(n).toBeLessThanOrEqual(d.lots.find((l) => l.lotId === id)!.availableQuantity);
    for (const [id, n] of perReq) {
      const r = d.requirements.find((x) => x.requirementId === id)!;
      expect(n).toBeLessThanOrEqual(r.remainingQuantity - r.pledgedQuantity);
    }
  });
  it("fills the critical blanket shortage from the surplus site and leaves size-M jackets unmet", () => {
    const d = seed();
    const plan = generatePlan(d.requirements, d.lots, ctx(d), "PLN-T");
    const blankets = plan.matches.find((m) => m.requirementId === "REQ-0001");
    expect(blankets).toMatchObject({ sourceFacilityId: "FAC-0001", destinationFacilityId: "FAC-0003", quantity: 30 });
    expect(plan.matches.some((m) => m.requirementId === "REQ-0005")).toBe(false);
    expect(plan.unmet.map((u) => u.requirementId)).toEqual(expect.arrayContaining(["REQ-0005", "REQ-0007"]));
    expect(plan.matches.some((m) => m.requirementId === "REQ-0009")).toBe(false); // already fully pledged
  });
  it("does not mutate its inputs (preview is read-only)", () => {
    const d = seed();
    const before = JSON.stringify([d.lots, d.requirements]);
    generatePlan(d.requirements, d.lots, ctx(d), "PLN-T");
    expect(JSON.stringify([d.lots, d.requirements])).toBe(before);
  });
});

describe("placement recommendations", () => {
  const d = seed();
  const nla = d.facilities.filter((f) => f.organizationId === "ORG-NLA");
  const ask = (over = {}) =>
    recommendPlacement(nla, { caseRef: "CASE-TEST", groupSize: 3, accessibilityNeeds: [], facilityType: null, originFacilityId: "FAC-0002", ...over }, { now: NOW, staleHours: 24 });
  it("recommends only operational facilities with enough places", () => {
    const r = ask();
    expect(r.options.map((o) => o.facilityId)).toEqual(["FAC-0001"]);
    expect(r.rejected.find((x) => x.facilityId === "FAC-0003")?.code).toBe("FACILITY_NOT_OPERATIONAL");
  });
  it("rejects on capacity and unsupported accessibility needs", () => {
    expect(ask({ groupSize: 36 }).rejected.find((x) => x.facilityId === "FAC-0001")?.code).toBe("INSUFFICIENT_CAPACITY");
    expect(ask({ accessibilityNeeds: ["Accessible beds"] }).rejected.find((x) => x.facilityId === "FAC-0001")?.code).toBe("ACCESSIBILITY_NOT_SUPPORTED");
  });
});

describe("state machines", () => {
  it("transfers cannot skip steps or be received twice", () => {
    expect(code(() => assertTransferTransition("DRAFT", "IN_TRANSIT"))).toBe("INVALID_STATE_TRANSITION");
    expect(code(() => assertTransferTransition("RECEIVED", "IN_TRANSIT"))).toBe("TRANSFER_ALREADY_RECEIVED");
    expect(code(() => assertTransferTransition("RESERVED", "PICKED_UP"))).toBe("NO_ERROR");
  });
  it("incidents follow OPEN → … → CLOSED and can be reopened from RESOLVED", () => {
    expect(code(() => assertIncidentTransition("OPEN", "RESOLVED"))).toBe("INVALID_STATE_TRANSITION");
    expect(code(() => assertIncidentTransition("RESOLVED", "IN_PROGRESS"))).toBe("NO_ERROR");
    expect(code(() => assertIncidentTransition("CLOSED", "OPEN"))).toBe("INVALID_STATE_TRANSITION");
  });
});
