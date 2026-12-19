/** Shared domain model. Mirrors backend/app/schemas. All timestamps are ISO-8601 UTC. */
export type Role =
  | "PLATFORM_ADMIN"
  | "NETWORK_COORDINATOR"
  | "FACILITY_MANAGER"
  | "INVENTORY_COORDINATOR"
  | "FIELD_VOLUNTEER"
  | "MAINTENANCE_STAFF";

export const ROLE_LABEL: Record<Role, string> = {
  PLATFORM_ADMIN: "Platform admin",
  NETWORK_COORDINATOR: "Network coordinator",
  FACILITY_MANAGER: "Facility manager",
  INVENTORY_COORDINATOR: "Inventory coordinator",
  FIELD_VOLUNTEER: "Field volunteer",
  MAINTENANCE_STAFF: "Maintenance staff",
};

export type Availability = "AVAILABLE" | "ON_SHIFT" | "OFF_DUTY";

export interface User {
  userId: string;
  name: string;
  email: string;
  role: Role;
  organizationId: string | null;
  facilityIds: string[];
  availability: Availability;
  responsibilities: string;
  onboarded: boolean;
}

export interface Organization {
  organizationId: string;
  name: string;
  type: "NGO_NETWORK" | "MUNICIPAL" | "COMMUNITY_RELIEF";
  contact: string;
  status: "PENDING" | "ACTIVE" | "SUSPENDED";
  configuration: {
    /** Minimum stock per shelter, keyed by resourceId. Organization-approved, not a regulation. */
    winterThresholds: Record<string, number>;
    staleReportHours: number;
    maxTransferKm: number;
  };
  createdAt: string;
}

export type FacilityStatus = "OPERATIONAL" | "LIMITED" | "FULL" | "TEMPORARILY_CLOSED" | "UNDER_MAINTENANCE";
export const FACILITY_STATUSES: FacilityStatus[] = [
  "OPERATIONAL",
  "LIMITED",
  "FULL",
  "TEMPORARILY_CLOSED",
  "UNDER_MAINTENANCE",
];
export type FacilityType = "NIGHT_SHELTER" | "FAMILY_SHELTER" | "WINTER_TEMPORARY" | "COMMUNITY_HALL";
export const FACILITY_TYPE_LABEL: Record<FacilityType, string> = {
  NIGHT_SHELTER: "Night shelter",
  FAMILY_SHELTER: "Family shelter",
  WINTER_TEMPORARY: "Temporary winter facility",
  COMMUNITY_HALL: "Community hall shelter",
};
export const ACCESSIBILITY_FEATURES = [
  "Step-free entry",
  "Accessible toilet",
  "Ground-floor beds",
  "Accessible beds",
  "Handrails",
] as const;
export const AMENITIES = ["Kitchen", "Bathing", "Lockers", "Laundry", "Family rooms", "First-aid point"] as const;

export interface Capacity {
  total: number;
  occupied: number;
  reserved: number;
  outOfService: number;
}

export interface Facility {
  facilityId: string;
  organizationId: string;
  name: string;
  facilityType: FacilityType;
  address: string;
  city: string;
  lat: number;
  lng: number;
  capacity: Capacity;
  accessibility: string[];
  amenities: string[];
  schedule: string;
  managerId: string | null;
  operationalStatus: FacilityStatus;
  acceptingPlacements: boolean;
  lastReportedAt: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export type OccupancyEventType =
  | "ADMISSION"
  | "DEPARTURE"
  | "BEDS_OUT_OF_SERVICE"
  | "BEDS_RESTORED"
  | "ADJUST_TOTAL"
  | "RESERVATION"
  | "RESERVATION_CANCELLED"
  | "RESERVATION_CONVERTED";

export interface OccupancyEvent {
  eventId: string;
  facilityId: string;
  organizationId: string;
  type: OccupancyEventType;
  count: number;
  caseRef: string | null;
  actorId: string;
  at: string;
  capacityAfter: Capacity;
}

export type TrackingType = "CONSUMABLE" | "REUSABLE_ASSET";
export type Condition = "NEW" | "GOOD" | "FAIR" | "POOR";
export const CONDITIONS: Condition[] = ["NEW", "GOOD", "FAIR", "POOR"];
export type LotSource = "DONATION" | "PURCHASE" | "TRANSFER_RECEIPT" | "CORRECTION";

export interface InventoryLot {
  lotId: string;
  organizationId: string;
  facilityId: string;
  resourceId: string;
  category: string;
  resourceName: string;
  unit: string;
  trackingType: TrackingType;
  totalQuantity: number;
  availableQuantity: number;
  reservedQuantity: number;
  /** Quantity that has left this lot through completed transfers. */
  allocatedQuantity: number;
  condition: Condition;
  attributes: Record<string, string>;
  expiryAt: string | null;
  batchNumber: string | null;
  source: LotSource;
  sourceNote: string;
  /** Reusable assets only. */
  inspectionStatus: "PASSED" | "DUE" | "FAILED" | null;
  maintenanceStatus: "SERVICEABLE" | "NEEDS_REPAIR" | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export type Priority = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
export const PRIORITIES: Priority[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
export type RequirementStatus = "OPEN" | "PARTIALLY_FULFILLED" | "FULFILLED" | "CANCELLED";

export interface Requirement {
  requirementId: string;
  organizationId: string;
  facilityId: string;
  resourceId: string;
  category: string;
  resourceName: string;
  unit: string;
  requestedQuantity: number;
  /** Not yet received at the destination. */
  remainingQuantity: number;
  /** Reserved or in transit against this requirement, not yet received. */
  pledgedQuantity: number;
  priority: Priority;
  requiredAttributes: Record<string, string>;
  minCondition: Condition;
  neededBy: string;
  notes: string;
  status: RequirementStatus;
  createdBy: string;
  version: number;
  createdAt: string;
}

export interface Reservation {
  reservationId: string;
  kind: "CAPACITY" | "INVENTORY";
  organizationId: string;
  facilityId: string;
  sourceLotId: string | null;
  requirementId: string | null;
  caseRef: string | null;
  quantity: number;
  status: "ACTIVE" | "CONSUMED" | "CANCELLED" | "EXPIRED";
  expiresAt: string;
  createdBy: string;
  createdAt: string;
}

export interface AllocationMatch {
  matchId: string;
  requirementId: string;
  lotId: string;
  sourceFacilityId: string;
  destinationFacilityId: string;
  resourceName: string;
  unit: string;
  quantity: number;
  requestedQuantity: number;
  availableQuantity: number;
  priority: Priority;
  distanceKm: number;
  score: number;
  factors: { urgency: number; proximity: number; expiry: number; coverage: number };
  reasons: string[];
  /** Versions seen at preview time; commit rejects if they moved. */
  lotVersion: number;
  requirementVersion: number;
}

export interface Rejection {
  requirementId: string;
  lotId: string;
  code: string;
  reason: string;
}

export interface AllocationPlan {
  planId: string;
  generatedAt: string;
  algorithm: string;
  weights: { urgency: number; proximity: number; expiry: number; coverage: number };
  matches: AllocationMatch[];
  rejections: Rejection[];
  unmet: { requirementId: string; remaining: number; reason: string }[];
}

export interface Allocation {
  allocationId: string;
  organizationId: string;
  matches: AllocationMatch[];
  transferIds: string[];
  createdBy: string;
  createdAt: string;
}

export type TransferStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "APPROVED"
  | "RESERVED"
  | "PICKED_UP"
  | "IN_TRANSIT"
  | "RECEIVED"
  | "PARTIALLY_RECEIVED"
  | "FAILED"
  | "CANCELLED";

export interface TransferItem {
  lotId: string;
  resourceId: string;
  resourceName: string;
  unit: string;
  quantity: number;
  receivedQuantity: number | null;
  requirementId: string | null;
  reservationId: string | null;
}

export interface Transfer {
  transferId: string;
  organizationId: string;
  sourceFacilityId: string;
  destinationFacilityId: string;
  items: TransferItem[];
  status: TransferStatus;
  initiatedBy: string;
  approvedBy: string | null;
  dispatchedBy: string | null;
  receivedBy: string | null;
  assignedVolunteerId: string | null;
  volunteerAccepted: boolean;
  collectionDeadline: string;
  instructions: string;
  discrepancyNote: string;
  allocationId: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export type UtilityType =
  | "DRINKING_WATER"
  | "ELECTRICITY"
  | "TOILETS"
  | "BATHING"
  | "KITCHEN"
  | "LIGHTING"
  | "FIRE_SAFETY"
  | "THERMAL_COMFORT"
  | "CONNECTIVITY";
export const UTILITY_LABEL: Record<UtilityType, string> = {
  DRINKING_WATER: "Drinking water",
  ELECTRICITY: "Electricity",
  TOILETS: "Toilets",
  BATHING: "Bathing facilities",
  KITCHEN: "Kitchen",
  LIGHTING: "Lighting",
  FIRE_SAFETY: "Fire-safety systems",
  THERMAL_COMFORT: "Thermal comfort",
  CONNECTIVITY: "Communication connectivity",
};
export const UTILITY_TYPES = Object.keys(UTILITY_LABEL) as UtilityType[];
export type UtilityStatus = "OPERATIONAL" | "LIMITED" | "UNAVAILABLE" | "UNDER_INSPECTION" | "UNKNOWN";

export interface UtilityReport {
  reportId: string;
  facilityId: string;
  organizationId: string;
  utilityType: UtilityType;
  status: UtilityStatus;
  verifiedAt: string;
  reportedBy: string;
  notes: string;
  incidentId: string | null;
}

/** Current view of one utility: latest report, or UNKNOWN when nothing was ever reported. */
export interface UtilityState {
  facilityId: string;
  utilityType: UtilityType;
  status: UtilityStatus;
  verifiedAt: string | null;
  reportedBy: string | null;
  notes: string;
  incidentId: string | null;
  stale: boolean;
}

export type IncidentCategory =
  | "WATER_OUTAGE"
  | "POWER_FAILURE"
  | "SANITATION"
  | "DAMAGED_EQUIPMENT"
  | "FIRE_SAFETY"
  | "FACILITY_MAINTENANCE"
  | "CLEANING"
  | "OTHER";
export const INCIDENT_CATEGORY_LABEL: Record<IncidentCategory, string> = {
  WATER_OUTAGE: "Water outage",
  POWER_FAILURE: "Power failure",
  SANITATION: "Sanitation issue",
  DAMAGED_EQUIPMENT: "Damaged equipment",
  FIRE_SAFETY: "Fire-safety issue",
  FACILITY_MAINTENANCE: "Facility maintenance",
  CLEANING: "Cleaning requirement",
  OTHER: "Other operational incident",
};
export type IncidentStatus = "OPEN" | "ACKNOWLEDGED" | "ASSIGNED" | "IN_PROGRESS" | "RESOLVED" | "VERIFIED" | "CLOSED";
export const INCIDENT_FLOW: IncidentStatus[] = [
  "OPEN",
  "ACKNOWLEDGED",
  "ASSIGNED",
  "IN_PROGRESS",
  "RESOLVED",
  "VERIFIED",
  "CLOSED",
];

export interface Incident {
  incidentId: string;
  organizationId: string;
  facilityId: string;
  category: IncidentCategory;
  severity: Priority;
  description: string;
  reporterId: string;
  assigneeId: string | null;
  createdAt: string;
  dueAt: string;
  status: IncidentStatus;
  resolutionNotes: string;
  resolvedAt: string | null;
  escalated: boolean;
  version: number;
  updatedAt: string;
}

export interface Handoff {
  handoffId: string;
  organizationId: string;
  facilityId: string;
  shiftLabel: string;
  createdBy: string;
  createdAt: string;
  facilityCondition: string;
  unresolvedIncidentIds: string[];
  pendingTransferIds: string[];
  capacityNotes: string;
  outstandingTasks: string[];
  instructions: string;
  status: "PENDING_REVIEW" | "ACKNOWLEDGED";
  reviewedBy: string | null;
  acknowledgedAt: string | null;
}

export interface Shift {
  shiftId: string;
  userId: string;
  facilityId: string;
  label: string;
  startsAt: string;
  endsAt: string;
}

export interface AuditEvent {
  eventId: string;
  entityId: string;
  entityType: string;
  organizationId: string | null;
  facilityId: string | null;
  actorId: string;
  action: string;
  summary: string;
  /** Small structured payload, e.g. { status } for status changes. Never personal data. */
  data: Record<string, string | number> | null;
  timestamp: string;
  correlationId: string;
}

export interface PlacementRequest {
  caseRef: string;
  groupSize: number;
  accessibilityNeeds: string[];
  facilityType: FacilityType | null;
  originFacilityId: string | null;
}
export interface PlacementOption {
  facilityId: string;
  facilityName: string;
  available: number;
  distanceKm: number | null;
  score: number;
  factors: { distance: number; balance: number; services: number };
  reasons: string[];
  cautions: string[];
  facilityVersion: number;
}
export interface PlacementResult {
  request: PlacementRequest;
  options: PlacementOption[];
  rejected: { facilityId: string; facilityName: string; code: string; reason: string }[];
  note: string;
}

export const CONFLICT_HELP: Record<string, string> = {
  INSUFFICIENT_CAPACITY: "Fewer places are free than requested. Refresh capacity and choose a smaller group or another facility.",
  INSUFFICIENT_STOCK: "Less stock is available than this plan needs. Regenerate the plan to use current quantities.",
  STALE_VERSION: "This record changed after you loaded it. Reload and review before trying again.",
  RESERVATION_ALREADY_EXISTS: "An active reservation already exists for this reference.",
  TRANSFER_ALREADY_RECEIVED: "This transfer was already confirmed as received.",
  INVALID_STATE_TRANSITION: "That step is not allowed from the current status.",
  FACILITY_NOT_OPERATIONAL: "The facility is not operational, so it cannot accept this action.",
};
