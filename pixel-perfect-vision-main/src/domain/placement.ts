import { availableBeds } from "./capacity";
import { distanceKm } from "./geo";
import { FACILITY_TYPE_LABEL, type Facility, type PlacementOption, type PlacementRequest, type PlacementResult } from "./types";

export const PLACEMENT_WEIGHTS = { distance: 0.4, balance: 0.35, services: 0.25 };
const MAX_KM = 40;

/**
 * Ranks alternative facilities for an anonymous group reference.
 * Output is a recommendation only: authorized staff must confirm with the facility.
 */
export function recommendPlacement(
  facilities: Facility[],
  request: PlacementRequest,
  opts: { now: Date; staleHours: number },
): PlacementResult {
  const origin = facilities.find((f) => f.facilityId === request.originFacilityId) ?? null;
  const options: PlacementOption[] = [];
  const rejected: PlacementResult["rejected"] = [];

  for (const f of facilities) {
    if (origin && f.facilityId === origin.facilityId) continue;
    const reject = (code: string, reason: string) => rejected.push({ facilityId: f.facilityId, facilityName: f.name, code, reason });
    const free = availableBeds(f.capacity);

    if (f.operationalStatus !== "OPERATIONAL") {
      reject("FACILITY_NOT_OPERATIONAL", `Status is ${f.operationalStatus.replaceAll("_", " ").toLowerCase()}.`);
      continue;
    }
    if (!f.acceptingPlacements) {
      reject("NOT_ACCEPTING", "Facility is not accepting placements.");
      continue;
    }
    if (free < request.groupSize) {
      reject("INSUFFICIENT_CAPACITY", `${free} places available, ${request.groupSize} needed.`);
      continue;
    }
    if (request.facilityType && f.facilityType !== request.facilityType) {
      reject("TYPE_NOT_APPROPRIATE", `${FACILITY_TYPE_LABEL[f.facilityType]} does not match the requested type.`);
      continue;
    }
    const missing = request.accessibilityNeeds.filter((n) => !f.accessibility.includes(n));
    if (missing.length) {
      reject("ACCESSIBILITY_NOT_SUPPORTED", `Does not provide: ${missing.join(", ")}.`);
      continue;
    }

    const km = origin ? distanceKm(origin, f) : null;
    const distance = km === null ? 0.5 : Math.max(0, 1 - km / MAX_KM);
    const loadAfter = (f.capacity.occupied + f.capacity.reserved + request.groupSize) / Math.max(1, f.capacity.total - f.capacity.outOfService);
    const balance = Math.max(0, 1 - loadAfter);
    const services = Math.min(1, f.amenities.length / 6);
    const score = PLACEMENT_WEIGHTS.distance * distance + PLACEMENT_WEIGHTS.balance * balance + PLACEMENT_WEIGHTS.services * services;

    const reasons = [
      `Operational and accepting placements.`,
      `${free} places available for a group of ${request.groupSize}.`,
    ];
    if (request.accessibilityNeeds.length) reasons.push(`Supports ${request.accessibilityNeeds.join(", ")}.`);
    if (km !== null) reasons.push(`${km.toFixed(1)} km from ${origin?.name}.`);
    reasons.push(`Would be ${Math.round(loadAfter * 100)}% full after this placement.`);
    if (f.amenities.length) reasons.push(`On-site: ${f.amenities.join(", ")}.`);

    const cautions: string[] = [];
    const ageHours = (opts.now.getTime() - new Date(f.lastReportedAt).getTime()) / 3_600_000;
    if (ageHours > opts.staleHours) cautions.push(`Capacity was last reported ${Math.round(ageHours)} hours ago — confirm before sending anyone.`);

    options.push({
      facilityId: f.facilityId,
      facilityName: f.name,
      available: free,
      distanceKm: km === null ? null : Math.round(km * 10) / 10,
      score: Math.round(score * 1000) / 1000,
      factors: { distance, balance, services },
      reasons,
      cautions,
      facilityVersion: f.version,
    });
  }

  options.sort((a, b) => b.score - a.score || a.facilityId.localeCompare(b.facilityId));
  return {
    request,
    options,
    rejected,
    note: "Recommendation only. An authorized staff member must confirm the placement with the receiving facility.",
  };
}
