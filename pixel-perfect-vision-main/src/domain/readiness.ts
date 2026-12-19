import { isIncidentOpen } from "./workflows";
import { getResource } from "./catalogue";
import type { Facility, Incident, InventoryLot, Organization, Requirement, UtilityState } from "./types";

export interface ReadinessLine {
  resourceId: string;
  resourceName: string;
  unit: string;
  category: string;
  onHand: number;
  threshold: number;
  met: boolean;
}
export interface FacilityReadiness {
  facilityId: string;
  facilityName: string;
  lines: ReadinessLine[];
  utilitiesNotVerified: string[];
  utilitiesDown: string[];
  openIncidents: number;
  unfulfilledRequirements: number;
  gaps: number;
  explanation: string;
}

/** Compares usable stock with the organization's own configured minimums. No universal rules. */
export function facilityReadiness(
  facility: Facility,
  org: Organization,
  lots: InventoryLot[],
  utilities: UtilityState[],
  incidents: Incident[],
  requirements: Requirement[],
  now: Date,
): FacilityReadiness {
  const mine = lots.filter((l) => l.facilityId === facility.facilityId && !(l.expiryAt && new Date(l.expiryAt) <= now));
  const lines: ReadinessLine[] = Object.entries(org.configuration.winterThresholds).map(([resourceId, threshold]) => {
    const res = getResource(resourceId);
    const onHand = mine.filter((l) => l.resourceId === resourceId).reduce((n, l) => n + l.availableQuantity, 0);
    return {
      resourceId,
      resourceName: res?.name ?? resourceId,
      unit: res?.unit ?? "units",
      category: res?.category ?? "other",
      onHand,
      threshold,
      met: onHand >= threshold,
    };
  });
  const util = utilities.filter((u) => u.facilityId === facility.facilityId);
  const label = (u: UtilityState) => u.utilityType.replaceAll("_", " ").toLowerCase();
  const utilitiesDown = util.filter((u) => u.status === "UNAVAILABLE" || u.status === "LIMITED").map(label);
  const utilitiesNotVerified = util.filter((u) => u.status === "UNKNOWN" || u.stale).map(label);
  const openIncidents = incidents.filter((i) => i.facilityId === facility.facilityId && isIncidentOpen(i.status)).length;
  const unfulfilled = requirements.filter(
    (r) => r.facilityId === facility.facilityId && (r.status === "OPEN" || r.status === "PARTIALLY_FULFILLED"),
  ).length;

  const ok = lines.filter((l) => l.met).map((l) => l.resourceName.toLowerCase());
  const below = lines.filter((l) => !l.met);
  const parts: string[] = [];
  if (!lines.length) parts.push(`${facility.name} has no winter thresholds configured yet.`);
  else if (!below.length) parts.push(`${facility.name} meets every configured winter threshold.`);
  else {
    const belowText = below.map((l) => `${l.resourceName.toLowerCase()} (${l.onHand} of ${l.threshold} ${l.unit})`).join(", ");
    parts.push(
      ok.length
        ? `${facility.name} has sufficient ${ok.slice(0, 3).join(", ")} but is below its configured threshold for ${belowText}.`
        : `${facility.name} is below its configured threshold for ${belowText}.`,
    );
  }
  if (utilitiesDown.length) parts.push(`Reported as limited or unavailable: ${utilitiesDown.join(", ")}.`);
  if (utilitiesNotVerified.length) parts.push(`Not verified within ${org.configuration.staleReportHours} hours: ${utilitiesNotVerified.join(", ")}.`);
  if (openIncidents) parts.push(`${openIncidents} open incident${openIncidents === 1 ? "" : "s"}.`);
  if (unfulfilled) parts.push(`${unfulfilled} unfulfilled requirement${unfulfilled === 1 ? "" : "s"}.`);

  return {
    facilityId: facility.facilityId,
    facilityName: facility.name,
    lines,
    utilitiesNotVerified,
    utilitiesDown,
    openIncidents,
    unfulfilledRequirements: unfulfilled,
    gaps: below.length + utilitiesDown.length + utilitiesNotVerified.length + openIncidents,
    explanation: parts.join(" "),
  };
}
