import type { Role, User } from "./types";

export type Action =
  | "org.manage"
  | "facility.create"
  | "facility.update"
  | "capacity.update"
  | "capacity.reserve"
  | "inventory.write"
  | "inventory.correct"
  | "requirement.write"
  | "allocation.plan"
  | "allocation.commit"
  | "transfer.create"
  | "transfer.approve"
  | "transfer.dispatch"
  | "transfer.carry"
  | "transfer.receive"
  | "utility.report"
  | "incident.create"
  | "incident.manage"
  | "incident.work"
  | "handoff.write"
  | "analytics.view"
  | "thresholds.update"
  | "staff.view"
  | "staff.manage"
  | "audit.view";

const PA: Role = "PLATFORM_ADMIN";
const NC: Role = "NETWORK_COORDINATOR";
const FM: Role = "FACILITY_MANAGER";
const IC: Role = "INVENTORY_COORDINATOR";
const FV: Role = "FIELD_VOLUNTEER";
const MS: Role = "MAINTENANCE_STAFF";

export const ROLE_ACTIONS: Record<Action, Role[]> = {
  "org.manage": [PA],
  "facility.create": [PA, NC],
  "facility.update": [NC, FM],
  "capacity.update": [NC, FM],
  "capacity.reserve": [NC, FM],
  "inventory.write": [NC, FM, IC],
  "inventory.correct": [NC, IC],
  "requirement.write": [NC, FM],
  "allocation.plan": [NC],
  "allocation.commit": [NC],
  "transfer.create": [NC, FM, IC],
  "transfer.approve": [NC],
  "transfer.dispatch": [NC, FM, IC],
  "transfer.carry": [FV, IC],
  "transfer.receive": [NC, FM, IC],
  "utility.report": [NC, FM, MS],
  "incident.create": [NC, FM, IC, MS, FV],
  "incident.manage": [NC, FM],
  "incident.work": [MS, FM],
  "handoff.write": [NC, FM, IC, MS],
  "analytics.view": [PA, NC, FM],
  "thresholds.update": [NC],
  "staff.view": [PA, NC, FM],
  "staff.manage": [PA, NC],
  "audit.view": [PA, NC],
};

/** Role check only. Organization and facility scope are checked separately. */
export function can(user: Pick<User, "role"> | null | undefined, action: Action): boolean {
  return !!user && ROLE_ACTIONS[action].includes(user.role);
}

export function canSeeOrganization(user: User, organizationId: string): boolean {
  return user.role === "PLATFORM_ADMIN" || user.organizationId === organizationId;
}

/** Coordinators see every facility in their organization; other roles only assigned facilities. */
export function canSeeFacility(user: User, facility: { facilityId: string; organizationId: string }): boolean {
  if (user.role === "PLATFORM_ADMIN") return true;
  if (user.organizationId !== facility.organizationId) return false;
  if (user.role === "NETWORK_COORDINATOR") return true;
  return user.facilityIds.includes(facility.facilityId);
}

export function homeRouteFor(role: Role): "/network/dashboard" | "/volunteer/dashboard" | "/incidents" | "/inventory" | "/admin" {
  switch (role) {
    case "FIELD_VOLUNTEER":
      return "/volunteer/dashboard";
    case "MAINTENANCE_STAFF":
      return "/incidents";
    case "INVENTORY_COORDINATOR":
      return "/inventory";
    case "PLATFORM_ADMIN":
      return "/admin";
    default:
      return "/network/dashboard";
  }
}
