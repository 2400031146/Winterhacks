import { applyOccupancyEvent } from "@/domain/capacity";
import { resourceByName } from "@/domain/catalogue";
import type {
  Allocation,
  AuditEvent,
  Capacity,
  Condition,
  Facility,
  Handoff,
  Incident,
  InventoryLot,
  OccupancyEvent,
  Organization,
  Requirement,
  Reservation,
  Shift,
  Transfer,
  User,
  UtilityReport,
  UtilityStatus,
  UtilityType,
} from "@/domain/types";
import { UTILITY_TYPES } from "@/domain/types";

/**
 * Deterministic synthetic demonstration dataset.
 * No real people, residents or organizations. Coordinates are demonstration coordinates.
 * The same seed is mirrored by scripts/seed_demo.py for DynamoDB.
 */
export interface DemoData {
  seededAt: string;
  organizations: Organization[];
  users: User[];
  facilities: Facility[];
  occupancyEvents: OccupancyEvent[];
  lots: InventoryLot[];
  requirements: Requirement[];
  reservations: Reservation[];
  allocations: Allocation[];
  transfers: Transfer[];
  utilityReports: UtilityReport[];
  incidents: Incident[];
  handoffs: Handoff[];
  shifts: Shift[];
  audit: AuditEvent[];
  idempotency: Record<string, { hash: string; result: unknown }>;
  counters: Record<string, number>;
}

const HOUR = 3_600_000;
const NLA = "ORG-NLA";
const RCR = "ORG-RCR";

export function buildSeed(now: Date): DemoData {
  const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * HOUR).toISOString();
  const inDays = (d: number) => new Date(now.getTime() + d * 24 * HOUR).toISOString();

  const organizations: Organization[] = [
    {
      organizationId: NLA,
      name: "Northlight Shelter Alliance",
      type: "NGO_NETWORK",
      contact: "operations@northlight.example",
      status: "ACTIVE",
      configuration: {
        winterThresholds: {
          [resourceByName("Blankets").resourceId]: 40,
          [resourceByName("Mattresses").resourceId]: 12,
          [resourceByName("Socks").resourceId]: 30,
          [resourceByName("Jackets").resourceId]: 15,
          [resourceByName("Dry ration kits").resourceId]: 10,
          [resourceByName("Bottled water").resourceId]: 100,
          [resourceByName("Emergency lights").resourceId]: 4,
        },
        staleReportHours: 24,
        maxTransferKm: 60,
      },
      createdAt: at(24 * 40),
    },
    {
      organizationId: RCR,
      name: "Riverbend Community Relief",
      type: "COMMUNITY_RELIEF",
      contact: "desk@riverbend.example",
      status: "ACTIVE",
      configuration: {
        winterThresholds: { [resourceByName("Blankets").resourceId]: 25, [resourceByName("Bottled water").resourceId]: 60 },
        staleReportHours: 24,
        maxTransferKm: 60,
      },
      createdAt: at(24 * 30),
    },
  ];

  const user = (userId: string, name: string, role: User["role"], organizationId: string | null, facilityIds: string[], availability: User["availability"], responsibilities: string): User => ({
    userId,
    name,
    email: `${userId.toLowerCase().replace("usr-", "")}@havenmesh.example`,
    role,
    organizationId,
    facilityIds,
    availability,
    responsibilities,
    onboarded: true,
  });
  const users: User[] = [
    user("USR-ADMIN", "Asha Verma", "PLATFORM_ADMIN", null, [], "AVAILABLE", "Platform configuration and organization approval"),
    user("USR-COORD", "Rohan Mehta", "NETWORK_COORDINATOR", NLA, [], "ON_SHIFT", "Network capacity, allocation approval, transfers"),
    user("USR-MANAGER", "Meera Nair", "FACILITY_MANAGER", NLA, ["FAC-0003"], "ON_SHIFT", "Ridge Road daily operations and handoffs"),
    user("USR-MANAGER2", "Imran Qureshi", "FACILITY_MANAGER", NLA, ["FAC-0001", "FAC-0002"], "AVAILABLE", "Central and Yamuna Bank operations"),
    user("USR-INVENTORY", "Kavita Rao", "INVENTORY_COORDINATOR", NLA, ["FAC-0001", "FAC-0002", "FAC-0003"], "ON_SHIFT", "Donation intake, stock records, outgoing transfers"),
    user("USR-VOLUNTEER", "Dev Malhotra", "FIELD_VOLUNTEER", NLA, ["FAC-0001", "FAC-0002", "FAC-0003"], "AVAILABLE", "Pickups and deliveries between shelters"),
    user("USR-MAINTENANCE", "Suresh Yadav", "MAINTENANCE_STAFF", NLA, ["FAC-0002", "FAC-0003"], "ON_SHIFT", "Plumbing, electrical and general repairs"),
    user("USR-RCOORD", "Leela Thomas", "NETWORK_COORDINATOR", RCR, [], "AVAILABLE", "Riverbend shelter coordination"),
  ];

  const fac = (
    n: number, organizationId: string, name: string, facilityType: Facility["facilityType"], address: string, lat: number, lng: number,
    capacity: Capacity, status: Facility["operationalStatus"], accessibility: string[], amenities: string[], managerId: string | null, reportedHoursAgo: number,
  ): Facility => ({
    facilityId: `FAC-000${n}`,
    organizationId,
    name,
    facilityType,
    address,
    city: "Delhi (demo)",
    lat,
    lng,
    capacity,
    accessibility,
    amenities,
    schedule: facilityType === "NIGHT_SHELTER" ? "Daily 18:00–08:00" : "Open 24 hours",
    managerId,
    operationalStatus: status,
    acceptingPlacements: status === "OPERATIONAL",
    lastReportedAt: at(reportedHoursAgo),
    version: 1,
    createdAt: at(24 * 30),
    updatedAt: at(reportedHoursAgo),
  });
  const facilities: Facility[] = [
    fac(1, NLA, "Northlight Central Night Shelter", "NIGHT_SHELTER", "Demo Block A, Central District", 28.6562, 77.241,
      { total: 120, occupied: 78, reserved: 4, outOfService: 3 }, "OPERATIONAL",
      ["Step-free entry", "Accessible toilet", "Ground-floor beds"], ["Kitchen", "Bathing", "Lockers", "First-aid point"], "USR-MANAGER2", 3),
    fac(2, NLA, "Yamuna Bank Family Shelter", "FAMILY_SHELTER", "Demo Lane 4, East Bank", 28.628, 77.278,
      { total: 60, occupied: 58, reserved: 2, outOfService: 0 }, "FULL",
      ["Step-free entry", "Accessible toilet", "Accessible beds"], ["Kitchen", "Bathing", "Family rooms", "Laundry"], "USR-MANAGER2", 5),
    fac(3, NLA, "Ridge Road Winter Facility", "WINTER_TEMPORARY", "Demo Plot 12, Ridge Road", 28.685, 77.19,
      { total: 80, occupied: 41, reserved: 0, outOfService: 6 }, "LIMITED",
      ["Ground-floor beds"], ["Kitchen"], "USR-MANAGER", 30),
    fac(4, RCR, "Riverbend Community Hall Shelter", "COMMUNITY_HALL", "Demo Hall, South Riverbend", 28.57, 77.23,
      { total: 45, occupied: 20, reserved: 0, outOfService: 0 }, "OPERATIONAL",
      ["Step-free entry"], ["Kitchen", "Bathing"], null, 6),
  ];

  // Occupancy history: a baseline eight days ago, then one recorded change per day that ends at today's figures.
  const occupancyEvents: OccupancyEvent[] = [];
  const history: Record<string, number[]> = {
    "FAC-0001": [64, 66, 70, 69, 73, 75, 76, 78],
    "FAC-0002": [49, 52, 54, 55, 57, 56, 58, 58],
    "FAC-0003": [22, 25, 29, 33, 36, 38, 40, 41],
    "FAC-0004": [14, 15, 17, 16, 18, 19, 21, 20],
  };
  let occ = 0;
  for (const f of facilities) {
    const series = history[f.facilityId] ?? [];
    let cap: Capacity = { total: f.capacity.total, occupied: series[0] ?? 0, reserved: 0, outOfService: 0 };
    const push = (type: OccupancyEvent["type"], count: number, hoursAgo: number, caseRef: string | null = null) => {
      if (type !== "ADJUST_TOTAL") cap = applyOccupancyEvent(cap, type, count);
      occupancyEvents.push({
        eventId: `OCC-${String(++occ).padStart(4, "0")}`,
        facilityId: f.facilityId,
        organizationId: f.organizationId,
        type,
        count,
        caseRef,
        actorId: f.managerId ?? "USR-RCOORD",
        at: at(hoursAgo),
        capacityAfter: cap,
      });
    };
    push("ADJUST_TOTAL", f.capacity.total, 24 * 8);
    series.slice(1).forEach((value, i) => {
      const diff = value - cap.occupied;
      const hoursAgo = 24 * (6 - i) + 12;
      if (diff > 0) push("ADMISSION", diff, hoursAgo);
      else if (diff < 0) push("DEPARTURE", -diff, hoursAgo);
    });
    if (f.capacity.outOfService) push("BEDS_OUT_OF_SERVICE", f.capacity.outOfService, 20);
    if (f.capacity.reserved) push("RESERVATION", f.capacity.reserved, 4, f.facilityId === "FAC-0001" ? "CASE-7F3K" : "CASE-2M9Q");
  }

  let lotN = 0;
  const lot = (
    facilityId: string, name: string, quantity: number, condition: Condition, attributes: Record<string, string> = {},
    extra: Partial<InventoryLot> = {},
  ): InventoryLot => {
    const r = resourceByName(name);
    const f = facilities.find((x) => x.facilityId === facilityId);
    const asset = r.trackingType === "REUSABLE_ASSET";
    return {
      lotId: `LOT-${String(++lotN).padStart(4, "0")}`,
      organizationId: f?.organizationId ?? NLA,
      facilityId,
      resourceId: r.resourceId,
      category: r.category,
      resourceName: r.name,
      unit: r.unit,
      trackingType: r.trackingType,
      totalQuantity: quantity,
      availableQuantity: quantity,
      reservedQuantity: 0,
      allocatedQuantity: 0,
      condition,
      attributes,
      expiryAt: null,
      batchNumber: null,
      source: "DONATION",
      sourceNote: "Demo donation drive",
      inspectionStatus: asset ? "PASSED" : null,
      maintenanceStatus: asset ? "SERVICEABLE" : null,
      version: 1,
      createdAt: at(24 * 6),
      updatedAt: at(24 * 2),
      ...extra,
    };
  };
  const food = (days: number, batch: string, netContent: string) => ({
    expiryAt: inDays(days),
    batchNumber: batch,
    source: "PURCHASE" as const,
    sourceNote: "Demo purchase order",
    attributes: { netContent, allergens: "None declared", storage: "Cool and dry", packaging: "Sealed" },
  });
  const lots: InventoryLot[] = [
    // Central — the surplus site
    lot("FAC-0001", "Blankets", 120, "GOOD", { material: "Wool blend", thermal: "Heavy" }),
    lot("FAC-0001", "Mattresses", 14, "GOOD", { dimensions: "183 × 76 cm", material: "Foam" }),
    lot("FAC-0001", "Mattresses", 6, "POOR", { dimensions: "183 × 76 cm", material: "Foam" }, { sourceNote: "Returned from use; worn" }),
    lot("FAC-0001", "Jackets", 25, "GOOD", { size: "L", ageRange: "Adult", season: "Winter" }),
    lot("FAC-0001", "Jackets", 18, "GOOD", { size: "S", ageRange: "Adult", season: "Winter" }),
    lot("FAC-0001", "Socks", 60, "NEW", { size: "One size", material: "Wool" }),
    lot("FAC-0001", "Hygiene kits", 40, "NEW", { packSize: "Single-person kit" }),
    lot("FAC-0001", "Dry ration kits", 30, "NEW", {}, { ...food(20, "DRK-2401", "5 kg kit"), availableQuantity: 20, reservedQuantity: 10 }),
    lot("FAC-0001", "Rice", 200, "NEW", {}, food(180, "RCE-1188", "25 kg sack")),
    lot("FAC-0001", "Bottled water", 400, "NEW", {}, food(120, "WTR-0912", "1 litre bottle")),
    lot("FAC-0001", "Packaged foods", 24, "NEW", {}, { ...food(-3, "PKF-0007", "200 g pack"), sourceNote: "Demo donation; past expiry" }),
    lot("FAC-0001", "Emergency lights", 10, "GOOD", { power: "Rechargeable" }),
    lot("FAC-0001", "Wheelchairs", 3, "GOOD", { model: "Manual folding", lastInspection: at(24 * 20).slice(0, 10) }),
    lot("FAC-0001", "Wheelchairs", 1, "FAIR", { model: "Manual folding" }, { inspectionStatus: "FAILED", maintenanceStatus: "NEEDS_REPAIR" }),
    lot("FAC-0001", "First-aid kits", 12, "NEW", { contents: "Basic dressings and antiseptic wipes" }, { expiryAt: inDays(300), batchNumber: "FAK-3310" }),
    lot("FAC-0001", "Detergent", 25, "NEW", { packSize: "1 kg", hazard: "Irritant" }),
    lot("FAC-0001", "Cooking pots", 8, "GOOD", { material: "Aluminium", capacity: "20 litres" }),
    lot("FAC-0001", "Soap", 20, "NEW", { packSize: "100 g" }, { source: "TRANSFER_RECEIPT", sourceNote: "Received from TRF-0001", createdAt: at(50) }),
    // Yamuna Bank
    lot("FAC-0002", "Blankets", 50, "GOOD", { material: "Fleece", thermal: "Medium" }),
    lot("FAC-0002", "Diapers", 30, "NEW", { packSize: "Pack of 20" }),
    lot("FAC-0002", "Soap", 100, "NEW", { packSize: "100 g" }, { availableQuantity: 80, allocatedQuantity: 20 }),
    lot("FAC-0002", "Sweaters", 20, "GOOD", { size: "M", ageRange: "Adult", season: "Winter" }),
    lot("FAC-0002", "Plates", 60, "GOOD", { material: "Steel" }),
    lot("FAC-0002", "Bottled water", 90, "NEW", {}, food(45, "WTR-0850", "1 litre bottle")),
    lot("FAC-0002", "Disinfectant", 15, "NEW", { packSize: "1 litre", hazard: "Irritant" }),
    lot("FAC-0002", "Lanterns", 6, "GOOD", { power: "Battery" }),
    // Ridge Road — the shortage site
    lot("FAC-0003", "Blankets", 12, "FAIR", { material: "Fleece", thermal: "Light" }),
    lot("FAC-0003", "Bottled water", 20, "NEW", {}, food(60, "WTR-0790", "1 litre bottle")),
    lot("FAC-0003", "Batteries", 40, "NEW", { power: "Battery", rating: "AA" }),
    lot("FAC-0003", "Plumbing materials", 3, "NEW", { specification: "Pipe fittings set" }),
    lot("FAC-0003", "Fire-safety equipment", 4, "GOOD", { specification: "Extinguisher, 4 kg" }, { inspectionStatus: "DUE" }),
    lot("FAC-0003", "Socks", 5, "NEW", { size: "One size" }),
    // Riverbend
    lot("FAC-0004", "Blankets", 30, "GOOD", { thermal: "Medium" }),
    lot("FAC-0004", "Rice", 80, "NEW", {}, food(150, "RCE-2001", "10 kg sack")),
    lot("FAC-0004", "Bottled water", 70, "NEW", {}, food(90, "WTR-1002", "1 litre bottle")),
    lot("FAC-0004", "Soap", 25, "NEW", { packSize: "100 g" }),
  ];
  const lotOf = (facilityId: string, name: string) => {
    const l = lots.find((x) => x.facilityId === facilityId && x.resourceName === name);
    if (!l) throw new Error(`seed: no lot ${name} at ${facilityId}`);
    return l;
  };

  let reqN = 0;
  const req = (
    facilityId: string, name: string, quantity: number, priority: Requirement["priority"], dueDays: number, notes: string,
    requiredAttributes: Record<string, string> = {}, minCondition: Condition = "FAIR", extra: Partial<Requirement> = {},
  ): Requirement => {
    const r = resourceByName(name);
    const f = facilities.find((x) => x.facilityId === facilityId);
    return {
      requirementId: `REQ-${String(++reqN).padStart(4, "0")}`,
      organizationId: f?.organizationId ?? NLA,
      facilityId,
      resourceId: r.resourceId,
      category: r.category,
      resourceName: r.name,
      unit: r.unit,
      requestedQuantity: quantity,
      remainingQuantity: quantity,
      pledgedQuantity: 0,
      priority,
      requiredAttributes,
      minCondition,
      neededBy: inDays(dueDays),
      notes,
      status: "OPEN",
      createdBy: f?.managerId ?? "USR-RCOORD",
      version: 1,
      createdAt: at(18),
      ...extra,
    };
  };
  const requirements: Requirement[] = [
    req("FAC-0003", "Blankets", 30, "CRITICAL", 1, "Night temperatures falling; current blankets are light grade.", { thermal: "Heavy" }, "GOOD"),
    req("FAC-0003", "Socks", 20, "HIGH", 2, "New arrivals without winter socks.", {}, "NEW"),
    req("FAC-0003", "Hygiene kits", 15, "MEDIUM", 3, "Stock exhausted on site."),
    req("FAC-0003", "Mattresses", 10, "HIGH", 2, "Six beds out of service due to damaged mattresses.", {}, "GOOD"),
    req("FAC-0002", "Jackets", 12, "HIGH", 2, "Medium sizes requested for teenagers and adults.", { size: "M" }, "GOOD"),
    req("FAC-0003", "Bottled water", 150, "CRITICAL", 1, "Drinking-water line is down (INC-0001)."),
    req("FAC-0002", "Packaged foods", 20, "MEDIUM", 4, "Ready-to-eat packs for late arrivals."),
    req("FAC-0004", "Hygiene kits", 10, "MEDIUM", 5, "Monthly replenishment."),
    req("FAC-0002", "Dry ration kits", 10, "MEDIUM", 2, "Kitchen stock for the week.", {}, "FAIR", { pledgedQuantity: 10 }),
    req("FAC-0001", "Soap", 20, "LOW", -2, "Replenish wash area.", {}, "FAIR", { remainingQuantity: 0, status: "FULFILLED", createdAt: at(80) }),
  ];

  const rationLot = lotOf("FAC-0001", "Dry ration kits");
  const soapLot = lotOf("FAC-0002", "Soap");
  const reservations: Reservation[] = [
    { reservationId: "RSV-0001", kind: "INVENTORY", organizationId: NLA, facilityId: "FAC-0002", sourceLotId: rationLot.lotId, requirementId: "REQ-0009", caseRef: null, quantity: 10, status: "ACTIVE", expiresAt: inDays(2), createdBy: "USR-COORD", createdAt: at(6) },
    { reservationId: "RSV-0002", kind: "CAPACITY", organizationId: NLA, facilityId: "FAC-0001", sourceLotId: null, requirementId: null, caseRef: "CASE-7F3K", quantity: 4, status: "ACTIVE", expiresAt: inDays(0.5), createdBy: "USR-COORD", createdAt: at(4) },
    { reservationId: "RSV-0003", kind: "CAPACITY", organizationId: NLA, facilityId: "FAC-0002", sourceLotId: null, requirementId: null, caseRef: "CASE-2M9Q", quantity: 2, status: "ACTIVE", expiresAt: inDays(0.5), createdBy: "USR-MANAGER2", createdAt: at(4) },
  ];

  const transferBase = { organizationId: NLA, volunteerAccepted: false, discrepancyNote: "", allocationId: null, version: 1 };
  const transfers: Transfer[] = [
    {
      ...transferBase,
      transferId: "TRF-0001",
      sourceFacilityId: "FAC-0002",
      destinationFacilityId: "FAC-0001",
      items: [{ lotId: soapLot.lotId, resourceId: soapLot.resourceId, resourceName: "Soap", unit: "bars", quantity: 20, receivedQuantity: 20, requirementId: "REQ-0010", reservationId: null }],
      status: "RECEIVED",
      initiatedBy: "USR-INVENTORY",
      approvedBy: "USR-COORD",
      dispatchedBy: "USR-INVENTORY",
      receivedBy: "USR-MANAGER2",
      assignedVolunteerId: "USR-VOLUNTEER",
      volunteerAccepted: true,
      collectionDeadline: at(52),
      instructions: "Collect from the store room; hand to the duty manager.",
      createdAt: at(60),
      updatedAt: at(50),
    },
    {
      ...transferBase,
      transferId: "TRF-0002",
      sourceFacilityId: "FAC-0001",
      destinationFacilityId: "FAC-0002",
      items: [{ lotId: rationLot.lotId, resourceId: rationLot.resourceId, resourceName: "Dry ration kits", unit: "kits", quantity: 10, receivedQuantity: null, requirementId: "REQ-0009", reservationId: "RSV-0001" }],
      status: "RESERVED",
      initiatedBy: "USR-INVENTORY",
      approvedBy: "USR-COORD",
      dispatchedBy: null,
      receivedBy: null,
      assignedVolunteerId: "USR-VOLUNTEER",
      collectionDeadline: inDays(0.25),
      instructions: "Ten sealed kits from rack C. Check batch DRK-2401 on each box.",
      createdAt: at(6),
      updatedAt: at(6),
    },
  ];

  const incidents: Incident[] = [
    { incidentId: "INC-0001", organizationId: NLA, facilityId: "FAC-0003", category: "WATER_OUTAGE", severity: "CRITICAL", description: "Main drinking-water line has had no supply since early morning. Tanker requested.", reporterId: "USR-MANAGER", assigneeId: "USR-MAINTENANCE", createdAt: at(9), dueAt: inDays(0.125), status: "IN_PROGRESS", resolutionNotes: "", resolvedAt: null, escalated: false, version: 4, updatedAt: at(7) },
    { incidentId: "INC-0002", organizationId: NLA, facilityId: "FAC-0002", category: "FACILITY_MAINTENANCE", severity: "MEDIUM", description: "Two bathing-area door latches are broken.", reporterId: "USR-MANAGER2", assigneeId: null, createdAt: at(26), dueAt: at(2), status: "OPEN", resolutionNotes: "", resolvedAt: null, escalated: false, version: 1, updatedAt: at(26) },
    { incidentId: "INC-0003", organizationId: NLA, facilityId: "FAC-0001", category: "DAMAGED_EQUIPMENT", severity: "LOW", description: "Locker hinge loose in row 3.", reporterId: "USR-MANAGER2", assigneeId: "USR-MAINTENANCE", createdAt: at(80), dueAt: at(56), status: "CLOSED", resolutionNotes: "Hinge replaced and tested.", resolvedAt: at(69), escalated: false, version: 7, updatedAt: at(60) },
    { incidentId: "INC-0004", organizationId: NLA, facilityId: "FAC-0001", category: "POWER_FAILURE", severity: "HIGH", description: "Dormitory B circuit tripped repeatedly.", reporterId: "USR-MANAGER2", assigneeId: "USR-MAINTENANCE", createdAt: at(124), dueAt: at(116), status: "CLOSED", resolutionNotes: "Faulty breaker replaced by licensed electrician.", resolvedAt: at(120), escalated: true, version: 7, updatedAt: at(118) },
  ];

  let utlN = 0;
  const rep = (facilityId: string, utilityType: UtilityType, status: UtilityStatus, hoursAgo: number, notes = "", incidentId: string | null = null): UtilityReport => ({
    reportId: `UTL-${String(++utlN).padStart(4, "0")}`,
    facilityId,
    organizationId: facilities.find((f) => f.facilityId === facilityId)?.organizationId ?? NLA,
    utilityType,
    status,
    verifiedAt: at(hoursAgo),
    reportedBy: facilityId === "FAC-0003" ? "USR-MANAGER" : facilityId === "FAC-0004" ? "USR-RCOORD" : "USR-MANAGER2",
    notes,
    incidentId,
  });
  const utilityReports: UtilityReport[] = [
    ...UTILITY_TYPES.map((u) => rep("FAC-0001", u, "OPERATIONAL", 3)),
    ...UTILITY_TYPES.filter((u) => u !== "BATHING").map((u) => rep("FAC-0002", u, "OPERATIONAL", 5)),
    rep("FAC-0002", "BATHING", "LIMITED", 5, "Two cubicles closed until latches are repaired.", "INC-0002"),
    rep("FAC-0003", "DRINKING_WATER", "UNAVAILABLE", 8, "No supply from the main line; bottled water in use.", "INC-0001"),
    rep("FAC-0003", "TOILETS", "LIMITED", 8, "Flushing by bucket while water is down.", "INC-0001"),
    rep("FAC-0003", "ELECTRICITY", "OPERATIONAL", 30),
    rep("FAC-0003", "LIGHTING", "OPERATIONAL", 30),
    rep("FAC-0003", "FIRE_SAFETY", "UNDER_INSPECTION", 8, "Extinguisher inspection due."),
    rep("FAC-0004", "DRINKING_WATER", "OPERATIONAL", 6),
    rep("FAC-0004", "ELECTRICITY", "OPERATIONAL", 6),
    rep("FAC-0004", "TOILETS", "OPERATIONAL", 6),
  ];

  const handoffs: Handoff[] = [
    { handoffId: "HND-0001", organizationId: NLA, facilityId: "FAC-0001", shiftLabel: "Night → Day", createdBy: "USR-MANAGER2", createdAt: at(27), facilityCondition: "All utilities working. Dormitory B circuit stable after repair.", unresolvedIncidentIds: [], pendingTransferIds: [], capacityNotes: "Two departures expected after breakfast.", outstandingTasks: ["Restock wash-area soap"], instructions: "Keep row 3 lockers closed until checked.", status: "ACKNOWLEDGED", reviewedBy: "USR-INVENTORY", acknowledgedAt: at(26) },
    { handoffId: "HND-0002", organizationId: NLA, facilityId: "FAC-0003", shiftLabel: "Day → Night", createdBy: "USR-MANAGER", createdAt: at(2), facilityCondition: "Drinking water still unavailable from the main line. Bottled water being rationed; 20 litres left on site.", unresolvedIncidentIds: ["INC-0001"], pendingTransferIds: [], capacityNotes: "Six beds out of service until mattresses arrive.", outstandingTasks: ["Meet the water tanker at the gate", "Record evening occupancy count", "Check extinguisher inspection tags"], instructions: "Call the coordinator if the tanker has not arrived by 21:00.", status: "PENDING_REVIEW", reviewedBy: null, acknowledgedAt: null },
  ];

  const shift = (n: number, userId: string, facilityId: string, label: string, startH: number, endH: number): Shift => ({
    shiftId: `SHF-000${n}`, userId, facilityId, label, startsAt: at(startH), endsAt: at(endH),
  });
  const shifts: Shift[] = [
    shift(1, "USR-MANAGER", "FAC-0003", "Day shift", 8, -2),
    shift(2, "USR-MAINTENANCE", "FAC-0003", "Repairs on call", 9, -3),
    shift(3, "USR-INVENTORY", "FAC-0001", "Intake desk", 6, -2),
    shift(4, "USR-MANAGER2", "FAC-0001", "Night shift", -2, -14),
    shift(5, "USR-VOLUNTEER", "FAC-0001", "Evening deliveries", -1, -5),
    shift(6, "USR-COORD", "FAC-0001", "Network desk", 7, -3),
  ];

  let evt = 0;
  const audit: AuditEvent[] = [];
  const log = (hoursAgo: number, actorId: string, action: string, entityType: string, entityId: string, organizationId: string, facilityId: string | null, summary: string, data: AuditEvent["data"] = null) =>
    audit.push({ eventId: `EVT-${String(++evt).padStart(5, "0")}`, entityId, entityType, organizationId, facilityId, actorId, action, summary, data, timestamp: at(hoursAgo), correlationId: `seed-${evt}` });
  for (const f of facilities) log(24 * 30, "USR-ADMIN", "facility.created", "Facility", f.facilityId, f.organizationId, f.facilityId, `${f.name} registered.`, { status: "OPERATIONAL" });
  log(124, "USR-MANAGER2", "incident.opened", "Incident", "INC-0004", NLA, "FAC-0001", "Power failure reported at Northlight Central.");
  log(120, "USR-MAINTENANCE", "incident.resolved", "Incident", "INC-0004", NLA, "FAC-0001", "Power failure resolved at Northlight Central.");
  log(69, "USR-MAINTENANCE", "incident.resolved", "Incident", "INC-0003", NLA, "FAC-0001", "Locker hinge repaired at Northlight Central.");
  log(50, "USR-MANAGER2", "transfer.received", "Transfer", "TRF-0001", NLA, "FAC-0001", "TRF-0001 received in full: 20 bars of soap.");
  log(27, "USR-MANAGER2", "handoff.created", "Handoff", "HND-0001", NLA, "FAC-0001", "Night → Day handoff recorded at Northlight Central.");
  log(26, "USR-INVENTORY", "handoff.acknowledged", "Handoff", "HND-0001", NLA, "FAC-0001", "Handoff acknowledged at Northlight Central.");
  log(26, "USR-MANAGER2", "incident.opened", "Incident", "INC-0002", NLA, "FAC-0002", "Maintenance issue opened at Yamuna Bank.");
  log(20, "USR-MANAGER2", "facility.status_changed", "Facility", "FAC-0002", NLA, "FAC-0002", "Yamuna Bank Family Shelter is now full.", { status: "FULL" });
  log(18, "USR-MANAGER", "requirement.created", "Requirement", "REQ-0001", NLA, "FAC-0003", "Ridge Road requested 30 heavy blankets.");
  log(9, "USR-MANAGER", "incident.opened", "Incident", "INC-0001", NLA, "FAC-0003", "Water outage reported at Ridge Road.");
  log(8, "USR-MANAGER", "utility.reported", "Facility", "FAC-0003", NLA, "FAC-0003", "Drinking water reported unavailable at Ridge Road.");
  log(8, "USR-MANAGER", "facility.status_changed", "Facility", "FAC-0003", NLA, "FAC-0003", "Ridge Road Winter Facility moved to limited operation.", { status: "LIMITED" });
  log(6, "USR-COORD", "transfer.reserved", "Transfer", "TRF-0002", NLA, "FAC-0002", "TRF-0002 reserved: 10 dry ration kits for Yamuna Bank.");
  log(4, "USR-COORD", "capacity.reserved", "Facility", "FAC-0001", NLA, "FAC-0001", "4 places reserved at Northlight Central for CASE-7F3K.");
  log(3, "USR-MANAGER2", "capacity.changed", "Facility", "FAC-0001", NLA, "FAC-0001", "Occupancy updated at Northlight Central: 78 occupied.");
  log(2, "USR-MANAGER", "handoff.created", "Handoff", "HND-0002", NLA, "FAC-0003", "Day → Night handoff recorded at Ridge Road; awaiting review.");

  return {
    seededAt: now.toISOString(),
    organizations,
    users,
    facilities,
    occupancyEvents,
    lots,
    requirements,
    reservations,
    allocations: [],
    transfers,
    utilityReports,
    incidents,
    handoffs,
    shifts,
    audit,
    idempotency: {},
    counters: { FAC: 4, LOT: lotN, REQ: reqN, RSV: 3, TRF: 2, INC: 4, UTL: utlN, HND: 2, EVT: evt, OCC: occ, ALC: 0, PLN: 0, ORG: 2 },
  };
}
