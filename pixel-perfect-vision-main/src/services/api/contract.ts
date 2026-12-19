import type { Analytics, AnalyticsFilters, NetworkDashboard } from "@/domain/analytics";
import type { CatalogueResource, CategoryDef } from "@/domain/catalogue";
import type { FacilityReadiness } from "@/domain/readiness";
import type {
  Allocation,
  AllocationMatch,
  AllocationPlan,
  AuditEvent,
  Condition,
  Facility,
  FacilityStatus,
  FacilityType,
  Handoff,
  Incident,
  IncidentCategory,
  IncidentStatus,
  InventoryLot,
  LotSource,
  OccupancyEvent,
  OccupancyEventType,
  Organization,
  PlacementRequest,
  PlacementResult,
  Priority,
  Requirement,
  Reservation,
  Shift,
  Transfer,
  TransferStatus,
  User,
  UtilityState,
  UtilityStatus,
  UtilityType,
} from "@/domain/types";

export interface FacilityInput {
  name: string;
  facilityType: FacilityType;
  organizationId: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  totalBeds: number;
  accessibility: string[];
  amenities: string[];
  schedule: string;
  managerId: string | null;
}
export interface LotInput {
  facilityId: string;
  resourceId: string;
  quantity: number;
  condition: Condition;
  attributes: Record<string, string>;
  expiryAt: string | null;
  batchNumber: string | null;
  source: LotSource;
  sourceNote: string;
  inspectionStatus: InventoryLot["inspectionStatus"];
  maintenanceStatus: InventoryLot["maintenanceStatus"];
}
export interface LotPatch {
  version: number;
  /** Stock correction: new total on hand. Requires inventory.correct. */
  correctedAvailable?: number;
  correctionReason?: string;
  condition?: Condition;
  inspectionStatus?: InventoryLot["inspectionStatus"];
  maintenanceStatus?: InventoryLot["maintenanceStatus"];
}
export interface RequirementInput {
  facilityId: string;
  resourceId: string;
  quantity: number;
  priority: Priority;
  requiredAttributes: Record<string, string>;
  minCondition: Condition;
  neededBy: string;
  notes: string;
}
export interface TransferInput {
  sourceFacilityId: string;
  destinationFacilityId: string;
  items: { lotId: string; quantity: number; requirementId: string | null }[];
  collectionDeadline: string;
  instructions: string;
  submit: boolean;
}
export interface IncidentInput {
  facilityId: string;
  category: IncidentCategory;
  severity: Priority;
  description: string;
  dueAt: string;
}
export interface IncidentPatch {
  status?: IncidentStatus;
  assigneeId?: string;
  resolutionNotes?: string;
  escalate?: boolean;
  idempotencyKey?: string;
}
export interface HandoffInput {
  facilityId: string;
  shiftLabel: string;
  facilityCondition: string;
  unresolvedIncidentIds: string[];
  pendingTransferIds: string[];
  capacityNotes: string;
  outstandingTasks: string[];
  instructions: string;
}

/**
 * The single data-access contract for the UI. Two implementations:
 *  - services/mock/demo-backend (in-browser, labelled DEMO MODE)
 *  - services/api/http-client   (FastAPI on AWS, /api/v1)
 */
export interface HavenApi {
  readonly mode: "demo" | "live";
  me(): Promise<User>;
  /** Records what the user asked for. Access itself is granted by a coordinator or administrator. */
  completeOnboarding(body: { requestedRole: string; requestedFacilityIds: string[]; responsibilities: string }): Promise<User>;
  updateStaff(userId: string, body: { role: User["role"]; facilityIds: string[] }): Promise<User>;

  listOrganizations(): Promise<Organization[]>;
  createOrganization(input: { name: string; type: Organization["type"]; contact: string }): Promise<Organization>;
  setOrganizationStatus(organizationId: string, status: Organization["status"]): Promise<Organization>;
  updateWinterThresholds(organizationId: string, thresholds: Record<string, number>): Promise<Organization>;

  listFacilities(): Promise<Facility[]>;
  getFacility(facilityId: string): Promise<Facility>;
  createFacility(input: FacilityInput): Promise<Facility>;
  updateFacilityStatus(facilityId: string, body: { status: FacilityStatus; acceptingPlacements: boolean; version: number }): Promise<Facility>;

  listOccupancyEvents(facilityId: string): Promise<OccupancyEvent[]>;
  postOccupancyEvent(facilityId: string, body: { type: OccupancyEventType; count: number; caseRef: string | null; idempotencyKey: string }): Promise<Facility>;
  reserveCapacity(facilityId: string, body: { count: number; caseRef: string; idempotencyKey: string; expectedVersion?: number }): Promise<Reservation>;
  listReservations(): Promise<Reservation[]>;
  resolveReservation(reservationId: string, action: "CANCEL" | "CONVERT"): Promise<Reservation>;
  recommendPlacement(request: PlacementRequest): Promise<PlacementResult>;

  catalogue(): Promise<{ categories: CategoryDef[]; resources: CatalogueResource[] }>;
  listLots(): Promise<InventoryLot[]>;
  createLot(input: LotInput): Promise<InventoryLot>;
  updateLot(lotId: string, patch: LotPatch): Promise<InventoryLot>;

  listRequirements(): Promise<Requirement[]>;
  createRequirement(input: RequirementInput): Promise<Requirement>;
  cancelRequirement(requirementId: string): Promise<Requirement>;

  previewAllocation(): Promise<AllocationPlan>;
  commitAllocation(body: { planId: string; matches: AllocationMatch[]; idempotencyKey: string }): Promise<Allocation>;
  listAllocations(): Promise<Allocation[]>;

  listTransfers(): Promise<Transfer[]>;
  createTransfer(input: TransferInput): Promise<Transfer>;
  updateTransferStatus(transferId: string, body: { status: TransferStatus; idempotencyKey: string }): Promise<Transfer>;
  assignVolunteer(transferId: string, userId: string): Promise<Transfer>;
  acceptTransferTask(transferId: string): Promise<Transfer>;
  receiveTransfer(transferId: string, body: { received: Record<string, number>; note: string; idempotencyKey: string }): Promise<Transfer>;

  listUtilities(): Promise<UtilityState[]>;
  reportUtility(facilityId: string, body: { utilityType: UtilityType; status: UtilityStatus; notes: string; incidentId: string | null }): Promise<UtilityState>;

  listIncidents(): Promise<Incident[]>;
  createIncident(input: IncidentInput): Promise<Incident>;
  updateIncident(incidentId: string, patch: IncidentPatch): Promise<Incident>;

  listHandoffs(): Promise<Handoff[]>;
  createHandoff(input: HandoffInput): Promise<Handoff>;
  acknowledgeHandoff(handoffId: string): Promise<Handoff>;

  listStaff(): Promise<User[]>;
  listShifts(): Promise<Shift[]>;
  listAudit(): Promise<AuditEvent[]>;

  dashboard(): Promise<NetworkDashboard>;
  analytics(filters: AnalyticsFilters): Promise<Analytics>;
  winterReadiness(): Promise<FacilityReadiness[]>;
}
