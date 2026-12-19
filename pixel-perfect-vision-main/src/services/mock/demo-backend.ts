import { computeAnalytics, computeDashboard, type Dataset } from "@/domain/analytics";
import { applyOccupancyEvent, availableBeds, reconcileStatus } from "@/domain/capacity";
import { CATALOGUE, CATEGORIES, getCategory, getResource } from "@/domain/catalogue";
import { ApiError, conflict, forbidden, invalid, notFound } from "@/domain/errors";
import { generatePlan } from "@/domain/matching";
import { can, canSeeFacility, canSeeOrganization, type Action } from "@/domain/permissions";
import { recommendPlacement } from "@/domain/placement";
import { facilityReadiness } from "@/domain/readiness";
import { assertIncidentTransition, assertTransferTransition } from "@/domain/workflows";
import type {
  AuditEvent,
  Facility,
  InventoryLot,
  Requirement,
  Transfer,
  User,
  UtilityState,
} from "@/domain/types";
import { UTILITY_TYPES } from "@/domain/types";
import type { HavenApi } from "../api/contract";
import { getSession } from "../session";
import { buildSeed, type DemoData } from "./seed";

/**
 * In-browser stand-in for the FastAPI backend, used only in DEMO MODE.
 * It enforces the same rules the real backend does: role and scope checks, optimistic versions,
 * all-or-nothing writes, idempotency keys and an append-only audit trail.
 */
const STORE_KEY = "havenmesh.demo.v1";
let memory: DemoData | null = null;

function load(): DemoData {
  if (memory) return memory;
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(STORE_KEY);
      if (raw) return (memory = JSON.parse(raw) as DemoData);
    } catch {
      /* fall through to a fresh seed */
    }
  }
  memory = buildSeed(new Date());
  persist();
  return memory;
}
function persist(): void {
  if (typeof window === "undefined" || !memory) return;
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(memory));
  } catch {
    /* storage full or blocked: keep working in memory */
  }
}
export function resetDemoData(): void {
  memory = buildSeed(new Date());
  persist();
}
/** Demo sign-in helper: the accounts that exist in the demo dataset. */
export function demoAccounts(): User[] {
  return load().users;
}
/** Organizations a new account may ask to join. Public: names only. */
export function demoOrganizations(): { organizationId: string; name: string }[] {
  return load().organizations.filter((o) => o.status === "ACTIVE").map((o) => ({ organizationId: o.organizationId, name: o.name }));
}
/** Self-registration always creates the lowest-privilege role with no facility access. */
export function registerDemoUser(input: { name: string; email: string; organizationId: string }): User {
  const d = load();
  if (input.name.trim().length < 2) throw invalid("Enter your name.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.email)) throw invalid("Enter a valid email address.");
  if (d.users.some((u) => u.email.toLowerCase() === input.email.toLowerCase())) throw conflict("ACCOUNT_EXISTS", "An account with this email already exists.");
  const org = d.organizations.find((o) => o.organizationId === input.organizationId);
  if (!org || org.status !== "ACTIVE") throw invalid("Choose an approved organization.");
  const user: User = {
    userId: `USR-${Date.now().toString(36).toUpperCase()}`,
    name: input.name.trim(),
    email: input.email.trim(),
    role: "FIELD_VOLUNTEER",
    organizationId: org.organizationId,
    facilityIds: [],
    availability: "AVAILABLE",
    responsibilities: "",
    onboarded: false,
  };
  d.users.push(user);
  persist();
  return user;
}

const delay = (ms = 140) => new Promise((r) => setTimeout(r, ms));
const nowIso = () => new Date().toISOString();
const pad = (n: number, w = 4) => String(n).padStart(w, "0");

function currentUser(d: DemoData): User {
  const s = getSession();
  const u = s ? d.users.find((x) => x.userId === s.userId) : undefined;
  if (!u) throw new ApiError(401, "UNAUTHENTICATED", "Your session has ended. Sign in again.");
  return u;
}
function need(u: User, action: Action): void {
  if (!can(u, action)) throw forbidden();
}
function nextId(d: DemoData, prefix: string, width = 4): string {
  const n = (d.counters[prefix] ?? 0) + 1;
  d.counters[prefix] = n;
  return `${prefix}-${pad(n, width)}`;
}
function audit(d: DemoData, u: User, action: string, entityType: string, entityId: string, organizationId: string | null, facilityId: string | null, summary: string, data: AuditEvent["data"] = null): void {
  d.audit.push({
    eventId: nextId(d, "EVT", 5),
    entityId,
    entityType,
    organizationId,
    facilityId,
    actorId: u.userId,
    action,
    summary,
    data,
    timestamp: nowIso(),
    correlationId: `demo-${Date.now().toString(36)}`,
  });
}
function facilityFor(d: DemoData, u: User, facilityId: string): Facility {
  const f = d.facilities.find((x) => x.facilityId === facilityId);
  if (!f) throw notFound("Facility");
  if (!canSeeFacility(u, f)) throw forbidden("You do not have access to this facility.");
  return f;
}
const visibleFacilityIds = (d: DemoData, u: User) => new Set(d.facilities.filter((f) => canSeeFacility(u, f)).map((f) => f.facilityId));

function utilityStates(d: DemoData, facilities: Facility[]): UtilityState[] {
  const now = Date.now();
  return facilities.flatMap((f) => {
    const staleMs = (d.organizations.find((o) => o.organizationId === f.organizationId)?.configuration.staleReportHours ?? 24) * 3_600_000;
    return UTILITY_TYPES.map((utilityType): UtilityState => {
      const last = d.utilityReports
        .filter((r) => r.facilityId === f.facilityId && r.utilityType === utilityType)
        .sort((a, b) => a.verifiedAt.localeCompare(b.verifiedAt))
        .at(-1);
      // A missing report is UNKNOWN — never assumed operational.
      if (!last) return { facilityId: f.facilityId, utilityType, status: "UNKNOWN", verifiedAt: null, reportedBy: null, notes: "", incidentId: null, stale: true };
      return {
        facilityId: f.facilityId,
        utilityType,
        status: last.status,
        verifiedAt: last.verifiedAt,
        reportedBy: last.reportedBy,
        notes: last.notes,
        incidentId: last.incidentId,
        stale: now - new Date(last.verifiedAt).getTime() > staleMs,
      };
    });
  });
}

function dataset(d: DemoData, u: User): Dataset {
  const ids = visibleFacilityIds(d, u);
  const facilities = d.facilities.filter((f) => ids.has(f.facilityId));
  const org = d.organizations.find((o) => o.organizationId === u.organizationId);
  return {
    facilities,
    lots: d.lots.filter((l) => ids.has(l.facilityId)),
    requirements: d.requirements.filter((r) => ids.has(r.facilityId)),
    transfers: d.transfers.filter((t) => ids.has(t.sourceFacilityId) || ids.has(t.destinationFacilityId)),
    incidents: d.incidents.filter((i) => ids.has(i.facilityId)),
    handoffs: d.handoffs.filter((h) => ids.has(h.facilityId)),
    utilities: utilityStates(d, facilities),
    occupancyEvents: d.occupancyEvents.filter((e) => ids.has(e.facilityId)),
    audit: d.audit.filter((a) => !a.facilityId || ids.has(a.facilityId)),
    staleHours: org?.configuration.staleReportHours ?? 24,
  };
}

/** Read: clone so callers can never mutate the store. */
async function read<T>(fn: (d: DemoData, u: User) => T): Promise<T> {
  await delay();
  const d = load();
  return structuredClone(fn(d, currentUser(d)));
}

/**
 * Write: runs against a draft copy and swaps it in only if nothing throws —
 * the demo equivalent of a DynamoDB TransactWriteItems call.
 */
async function write<T>(fn: (d: DemoData, u: User) => T, idem?: { key: string; hash: string }): Promise<T> {
  await delay(220);
  const draft = structuredClone(load());
  const u = currentUser(draft);
  if (idem) {
    const prior = draft.idempotency[idem.key];
    if (prior) {
      if (prior.hash !== idem.hash) throw conflict("IDEMPOTENCY_KEY_REUSED", "This idempotency key was already used for a different request.");
      return structuredClone(prior.result) as T; // replay: no second business effect
    }
  }
  const result = fn(draft, u);
  if (idem) draft.idempotency[idem.key] = { hash: idem.hash, result: structuredClone(result) };
  memory = draft;
  persist();
  return structuredClone(result);
}

function touchRequirement(r: Requirement): void {
  r.status = r.status === "CANCELLED" ? "CANCELLED" : r.remainingQuantity <= 0 ? "FULFILLED" : r.remainingQuantity < r.requestedQuantity ? "PARTIALLY_FULFILLED" : "OPEN";
  r.version += 1;
}

/** Reserve stock for every item of a transfer. Each lot is updated exactly once. */
function reserveTransferStock(d: DemoData, u: User, t: Transfer): void {
  const perLot = new Map<string, number>();
  for (const it of t.items) perLot.set(it.lotId, (perLot.get(it.lotId) ?? 0) + it.quantity);
  for (const [lotId, qty] of perLot) {
    const lot = d.lots.find((l) => l.lotId === lotId);
    if (!lot) throw notFound(`Lot ${lotId}`);
    if (lot.availableQuantity < qty) {
      throw conflict("INSUFFICIENT_STOCK", `${lot.lotId} has ${lot.availableQuantity} ${lot.unit} available; ${qty} requested.`, { lotId, available: lot.availableQuantity, requested: qty });
    }
    lot.availableQuantity -= qty;
    lot.reservedQuantity += qty;
    lot.version += 1;
    lot.updatedAt = nowIso();
  }
  for (const it of t.items) {
    const rsv = nextId(d, "RSV");
    it.reservationId = rsv;
    d.reservations.push({
      reservationId: rsv, kind: "INVENTORY", organizationId: t.organizationId, facilityId: t.destinationFacilityId, sourceLotId: it.lotId,
      requirementId: it.requirementId, caseRef: null, quantity: it.quantity, status: "ACTIVE",
      expiresAt: new Date(Date.now() + 72 * 3_600_000).toISOString(), createdBy: u.userId, createdAt: nowIso(),
    });
    const r = it.requirementId ? d.requirements.find((x) => x.requirementId === it.requirementId) : undefined;
    if (r) {
      r.pledgedQuantity += it.quantity;
      r.version += 1;
    }
  }
}
function releaseTransferStock(d: DemoData, t: Transfer): void {
  for (const it of t.items) {
    if (!it.reservationId) continue;
    const rsv = d.reservations.find((r) => r.reservationId === it.reservationId);
    if (!rsv || rsv.status !== "ACTIVE") continue;
    rsv.status = "CANCELLED";
    const lot = d.lots.find((l) => l.lotId === it.lotId);
    if (lot) {
      lot.reservedQuantity -= it.quantity;
      lot.availableQuantity += it.quantity;
      lot.version += 1;
    }
    const r = it.requirementId ? d.requirements.find((x) => x.requirementId === it.requirementId) : undefined;
    if (r) {
      r.pledgedQuantity = Math.max(0, r.pledgedQuantity - it.quantity);
      r.version += 1;
    }
  }
}

export const demoApi: HavenApi = {
  mode: "demo",
  me: () => read((_d, u) => u),
  completeOnboarding: (body) =>
    write((d, u) => {
      const allowed = new Set(d.facilities.filter((f) => f.organizationId === u.organizationId).map((f) => f.facilityId));
      const wanted = body.requestedFacilityIds.filter((id) => allowed.has(id));
      // Only records the request: role and facility access stay unchanged until a coordinator grants them.
      u.responsibilities = [body.responsibilities.trim(), body.requestedRole ? `Requested role: ${body.requestedRole}.` : "", wanted.length ? `Requested facilities: ${wanted.join(", ")}.` : ""].filter(Boolean).join(" ").slice(0, 400);
      u.onboarded = true;
      audit(d, u, "user.onboarded", "User", u.userId, u.organizationId, null, `${u.name} completed onboarding and requested access.`);
      return u;
    }),
  updateStaff: (userId, body) =>
    write((d, u) => {
      need(u, "staff.manage");
      const target = d.users.find((x) => x.userId === userId);
      if (!target) throw notFound("User");
      if (u.role !== "PLATFORM_ADMIN") {
        if (target.organizationId !== u.organizationId) throw forbidden("You can only manage staff in your organization.");
        if (target.role === "PLATFORM_ADMIN" || target.role === "NETWORK_COORDINATOR" || body.role === "PLATFORM_ADMIN" || body.role === "NETWORK_COORDINATOR") {
          throw forbidden("Only a platform administrator can grant or change administrator and coordinator roles.");
        }
      }
      if (target.userId === u.userId) throw forbidden("You cannot change your own access.");
      const allowed = new Set(d.facilities.filter((f) => f.organizationId === target.organizationId).map((f) => f.facilityId));
      if (body.facilityIds.some((id) => !allowed.has(id))) throw invalid("Facilities must belong to the user's organization.");
      target.role = body.role;
      target.facilityIds = body.facilityIds;
      audit(d, u, "user.access_changed", "User", target.userId, target.organizationId, null, `${target.name} set to ${body.role.replaceAll("_", " ").toLowerCase()} with ${body.facilityIds.length} facilities.`);
      return target;
    }),

  listOrganizations: () => read((d, u) => d.organizations.filter((o) => canSeeOrganization(u, o.organizationId))),
  createOrganization: (input) =>
    write((d, u) => {
      need(u, "org.manage");
      if (input.name.trim().length < 3) throw invalid("Organization name is too short.");
      const org = {
        organizationId: `ORG-${pad((d.counters["ORG"] = (d.counters["ORG"] ?? 0) + 1), 3)}`,
        name: input.name.trim(), type: input.type, contact: input.contact.trim(), status: "PENDING" as const,
        configuration: { winterThresholds: {}, staleReportHours: 24, maxTransferKm: 60 }, createdAt: nowIso(),
      };
      d.organizations.push(org);
      audit(d, u, "organization.registered", "Organization", org.organizationId, org.organizationId, null, `${org.name} registered; awaiting approval.`);
      return org;
    }),
  setOrganizationStatus: (organizationId, status) =>
    write((d, u) => {
      need(u, "org.manage");
      const org = d.organizations.find((o) => o.organizationId === organizationId);
      if (!org) throw notFound("Organization");
      org.status = status;
      audit(d, u, "organization.status_changed", "Organization", org.organizationId, org.organizationId, null, `${org.name} is now ${status.toLowerCase()}.`);
      return org;
    }),
  updateWinterThresholds: (organizationId, thresholds) =>
    write((d, u) => {
      need(u, "thresholds.update");
      if (u.organizationId !== organizationId) throw forbidden();
      const org = d.organizations.find((o) => o.organizationId === organizationId);
      if (!org) throw notFound("Organization");
      for (const [id, v] of Object.entries(thresholds)) {
        if (!getResource(id) || !Number.isInteger(v) || v < 0) throw invalid("Thresholds must be whole numbers for known resources.");
      }
      org.configuration.winterThresholds = Object.fromEntries(Object.entries(thresholds).filter(([, v]) => v > 0));
      audit(d, u, "organization.thresholds_updated", "Organization", org.organizationId, org.organizationId, null, `Winter thresholds updated for ${org.name}.`);
      return org;
    }),

  listFacilities: () => read((d, u) => d.facilities.filter((f) => canSeeFacility(u, f))),
  getFacility: (facilityId) => read((d, u) => facilityFor(d, u, facilityId)),
  createFacility: (input) =>
    write((d, u) => {
      need(u, "facility.create");
      if (!canSeeOrganization(u, input.organizationId)) throw forbidden("You can only register facilities for your organization.");
      const org = d.organizations.find((o) => o.organizationId === input.organizationId);
      if (!org || org.status !== "ACTIVE") throw invalid("The organization must be approved before facilities are added.");
      if (input.name.trim().length < 3) throw invalid("Facility name is too short.");
      if (!Number.isInteger(input.totalBeds) || input.totalBeds < 1) throw invalid("Total beds must be a whole number of at least 1.");
      if (Math.abs(input.lat) > 90 || Math.abs(input.lng) > 180) throw invalid("Coordinates are out of range.");
      const ts = nowIso();
      const f: Facility = {
        facilityId: nextId(d, "FAC"), organizationId: input.organizationId, name: input.name.trim(), facilityType: input.facilityType,
        address: input.address.trim(), city: input.city.trim(), lat: input.lat, lng: input.lng,
        capacity: { total: input.totalBeds, occupied: 0, reserved: 0, outOfService: 0 },
        accessibility: input.accessibility, amenities: input.amenities, schedule: input.schedule, managerId: input.managerId,
        operationalStatus: "OPERATIONAL", acceptingPlacements: true, lastReportedAt: ts, version: 1, createdAt: ts, updatedAt: ts,
      };
      d.facilities.push(f);
      d.occupancyEvents.push({ eventId: nextId(d, "OCC"), facilityId: f.facilityId, organizationId: f.organizationId, type: "ADJUST_TOTAL", count: f.capacity.total, caseRef: null, actorId: u.userId, at: ts, capacityAfter: f.capacity });
      audit(d, u, "facility.created", "Facility", f.facilityId, f.organizationId, f.facilityId, `${f.name} registered with ${f.capacity.total} beds.`, { status: "OPERATIONAL" });
      return f;
    }),
  updateFacilityStatus: (facilityId, body) =>
    write((d, u) => {
      need(u, "facility.update");
      const f = facilityFor(d, u, facilityId);
      if (f.version !== body.version) throw conflict("STALE_VERSION", "This facility changed after you opened it. Reload and try again.", { current: f.version });
      if (body.status === "FULL" && availableBeds(f.capacity) > 0) throw invalid("A facility with available places cannot be marked full.");
      if (body.status === "OPERATIONAL" && availableBeds(f.capacity) === 0) throw invalid("No places are available; the facility stays full until capacity frees up.");
      const changed = f.operationalStatus !== body.status;
      f.operationalStatus = body.status;
      f.acceptingPlacements = body.status === "OPERATIONAL" && body.acceptingPlacements;
      f.version += 1;
      f.updatedAt = nowIso();
      audit(d, u, "facility.status_changed", "Facility", f.facilityId, f.organizationId, f.facilityId,
        changed ? `${f.name} status set to ${body.status.replaceAll("_", " ").toLowerCase()}.` : `${f.name} placement intake ${f.acceptingPlacements ? "opened" : "paused"}.`, { status: body.status });
      return f;
    }),

  listOccupancyEvents: (facilityId) =>
    read((d, u) => {
      facilityFor(d, u, facilityId);
      return d.occupancyEvents.filter((e) => e.facilityId === facilityId).sort((a, b) => b.at.localeCompare(a.at));
    }),
  postOccupancyEvent: (facilityId, body) =>
    write((d, u) => {
      need(u, "capacity.update");
      const f = facilityFor(d, u, facilityId);
      if (body.type.startsWith("RESERVATION")) throw invalid("Use the reservation actions for reserved places.");
      if (body.type === "ADMISSION" && (f.operationalStatus === "TEMPORARILY_CLOSED" || f.operationalStatus === "UNDER_MAINTENANCE")) {
        throw conflict("FACILITY_NOT_OPERATIONAL", `${f.name} is not operational, so admissions cannot be recorded.`);
      }
      f.capacity = applyOccupancyEvent(f.capacity, body.type, body.count);
      const before = f.operationalStatus;
      f.operationalStatus = reconcileStatus(f.operationalStatus, f.capacity);
      if (f.operationalStatus === "FULL") f.acceptingPlacements = false;
      if (before === "FULL" && f.operationalStatus === "OPERATIONAL") f.acceptingPlacements = true;
      f.lastReportedAt = f.updatedAt = nowIso();
      f.version += 1;
      d.occupancyEvents.push({ eventId: nextId(d, "OCC"), facilityId, organizationId: f.organizationId, type: body.type, count: body.count, caseRef: body.caseRef, actorId: u.userId, at: f.updatedAt, capacityAfter: f.capacity });
      audit(d, u, "capacity.changed", "Facility", facilityId, f.organizationId, facilityId, `${body.type.replaceAll("_", " ").toLowerCase()} of ${body.count} at ${f.name}; ${availableBeds(f.capacity)} places now available.`);
      if (before !== f.operationalStatus) audit(d, u, "facility.status_changed", "Facility", facilityId, f.organizationId, facilityId, `${f.name} is now ${f.operationalStatus.toLowerCase()}.`, { status: f.operationalStatus });
      return f;
    }, { key: body.idempotencyKey, hash: JSON.stringify([facilityId, body.type, body.count, body.caseRef]) }),
  reserveCapacity: (facilityId, body) =>
    write((d, u) => {
      need(u, "capacity.reserve");
      const f = facilityFor(d, u, facilityId);
      if (!/^[A-Z0-9-]{4,20}$/.test(body.caseRef)) throw invalid("Use an anonymous reference such as CASE-4K2P — never a name.");
      if (f.operationalStatus !== "OPERATIONAL" && f.operationalStatus !== "FULL") throw conflict("FACILITY_NOT_OPERATIONAL", `${f.name} is ${f.operationalStatus.replaceAll("_", " ").toLowerCase()} and cannot take a reservation.`);
      if (body.expectedVersion !== undefined && body.expectedVersion !== f.version) throw conflict("STALE_VERSION", "Capacity changed since the recommendation was made.");
      if (d.reservations.some((r) => r.kind === "CAPACITY" && r.status === "ACTIVE" && r.caseRef === body.caseRef)) {
        throw conflict("RESERVATION_ALREADY_EXISTS", `An active reservation already exists for ${body.caseRef}.`);
      }
      // Condition check + update + reservation + audit succeed or fail together.
      f.capacity = applyOccupancyEvent(f.capacity, "RESERVATION", body.count);
      f.operationalStatus = reconcileStatus(f.operationalStatus, f.capacity);
      if (f.operationalStatus === "FULL") f.acceptingPlacements = false;
      f.version += 1;
      f.updatedAt = nowIso();
      const r = {
        reservationId: nextId(d, "RSV"), kind: "CAPACITY" as const, organizationId: f.organizationId, facilityId, sourceLotId: null, requirementId: null,
        caseRef: body.caseRef, quantity: body.count, status: "ACTIVE" as const, expiresAt: new Date(Date.now() + 12 * 3_600_000).toISOString(), createdBy: u.userId, createdAt: f.updatedAt,
      };
      d.reservations.push(r);
      d.occupancyEvents.push({ eventId: nextId(d, "OCC"), facilityId, organizationId: f.organizationId, type: "RESERVATION", count: body.count, caseRef: body.caseRef, actorId: u.userId, at: f.updatedAt, capacityAfter: f.capacity });
      audit(d, u, "capacity.reserved", "Facility", facilityId, f.organizationId, facilityId, `${body.count} places reserved at ${f.name} for ${body.caseRef}.`);
      return r;
    }, { key: body.idempotencyKey, hash: JSON.stringify([facilityId, body.count, body.caseRef]) }),
  listReservations: () =>
    read((d, u) => {
      const ids = visibleFacilityIds(d, u);
      return d.reservations.filter((r) => ids.has(r.facilityId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }),
  resolveReservation: (reservationId, action) =>
    write((d, u) => {
      need(u, "capacity.reserve");
      const r = d.reservations.find((x) => x.reservationId === reservationId);
      if (!r || r.kind !== "CAPACITY") throw notFound("Reservation");
      const f = facilityFor(d, u, r.facilityId);
      if (r.status !== "ACTIVE") throw conflict("INVALID_STATE_TRANSITION", `Reservation is already ${r.status.toLowerCase()}.`);
      const type = action === "CANCEL" ? "RESERVATION_CANCELLED" : "RESERVATION_CONVERTED";
      f.capacity = applyOccupancyEvent(f.capacity, type, r.quantity);
      f.operationalStatus = reconcileStatus(f.operationalStatus, f.capacity);
      if (f.operationalStatus === "OPERATIONAL" && availableBeds(f.capacity) > 0) f.acceptingPlacements = true;
      f.version += 1;
      f.lastReportedAt = f.updatedAt = nowIso();
      r.status = action === "CANCEL" ? "CANCELLED" : "CONSUMED";
      d.occupancyEvents.push({ eventId: nextId(d, "OCC"), facilityId: f.facilityId, organizationId: f.organizationId, type, count: r.quantity, caseRef: r.caseRef, actorId: u.userId, at: f.updatedAt, capacityAfter: f.capacity });
      audit(d, u, action === "CANCEL" ? "capacity.reservation_cancelled" : "capacity.admitted", "Facility", f.facilityId, f.organizationId, f.facilityId,
        action === "CANCEL" ? `Reservation ${r.reservationId} cancelled at ${f.name}.` : `${r.quantity} reserved places admitted at ${f.name} (${r.caseRef}).`);
      return r;
    }),
  recommendPlacement: (request) =>
    read((d, u) => {
      need(u, "capacity.reserve");
      if (!Number.isInteger(request.groupSize) || request.groupSize < 1) throw invalid("Group size must be at least 1.");
      const facilities = d.facilities.filter((f) => canSeeOrganization(u, f.organizationId) && (u.role === "PLATFORM_ADMIN" || f.organizationId === u.organizationId));
      const org = d.organizations.find((o) => o.organizationId === u.organizationId);
      return recommendPlacement(facilities, request, { now: new Date(), staleHours: org?.configuration.staleReportHours ?? 24 });
    }),

  catalogue: () => read(() => ({ categories: CATEGORIES, resources: CATALOGUE })),
  listLots: () =>
    read((d, u) => {
      const ids = visibleFacilityIds(d, u);
      return d.lots.filter((l) => ids.has(l.facilityId));
    }),
  createLot: (input) =>
    write((d, u) => {
      need(u, "inventory.write");
      const f = facilityFor(d, u, input.facilityId);
      const res = getResource(input.resourceId);
      const cat = res ? getCategory(res.category) : undefined;
      if (!res || !cat) throw invalid("Choose a resource from the catalogue.");
      if (!Number.isInteger(input.quantity) || input.quantity < 1) throw invalid("Quantity must be a whole number of at least 1.");
      if (input.source === "CORRECTION") need(u, "inventory.correct");
      for (const a of cat.attributes) if (a.required && !input.attributes[a.key]?.trim()) throw invalid(`${a.label} is required for ${cat.short.toLowerCase()}.`);
      if (cat.expiryTracked) {
        if (!input.expiryAt) throw invalid("An expiry date is required for this category.");
        if (new Date(input.expiryAt) <= new Date()) throw invalid("Expired stock cannot be registered as available inventory.");
      }
      if (input.attributes["packaging"] === "Damaged") throw invalid("Food with damaged packaging does not meet the acceptance rule.");
      const asset = res.trackingType === "REUSABLE_ASSET";
      const ts = nowIso();
      const lot: InventoryLot = {
        lotId: nextId(d, "LOT"), organizationId: f.organizationId, facilityId: f.facilityId, resourceId: res.resourceId, category: res.category,
        resourceName: res.name, unit: res.unit, trackingType: res.trackingType, totalQuantity: input.quantity, availableQuantity: input.quantity,
        reservedQuantity: 0, allocatedQuantity: 0, condition: input.condition, attributes: input.attributes,
        expiryAt: cat.expiryTracked ? input.expiryAt : null, batchNumber: input.batchNumber, source: input.source, sourceNote: input.sourceNote,
        inspectionStatus: asset ? (input.inspectionStatus ?? "DUE") : null, maintenanceStatus: asset ? (input.maintenanceStatus ?? "SERVICEABLE") : null,
        version: 1, createdAt: ts, updatedAt: ts,
      };
      d.lots.push(lot);
      audit(d, u, "inventory.registered", "InventoryLot", lot.lotId, lot.organizationId, lot.facilityId, `${lot.totalQuantity} ${lot.unit} of ${lot.resourceName.toLowerCase()} registered at ${f.name} (${input.source.replaceAll("_", " ").toLowerCase()}).`);
      return lot;
    }),
  updateLot: (lotId, patch) =>
    write((d, u) => {
      need(u, "inventory.write");
      const lot = d.lots.find((l) => l.lotId === lotId);
      if (!lot) throw notFound("Lot");
      const f = facilityFor(d, u, lot.facilityId);
      if (lot.version !== patch.version) throw conflict("STALE_VERSION", "This lot changed after you opened it. Reload and try again.");
      const notes: string[] = [];
      if (patch.correctedAvailable !== undefined) {
        need(u, "inventory.correct");
        if (!Number.isInteger(patch.correctedAvailable) || patch.correctedAvailable < 0) throw invalid("Corrected quantity must be zero or more.");
        if (!patch.correctionReason?.trim()) throw invalid("A reason is required for a stock correction.");
        const diff = patch.correctedAvailable - lot.availableQuantity;
        lot.availableQuantity = patch.correctedAvailable;
        lot.totalQuantity += diff;
        notes.push(`available corrected by ${diff >= 0 ? "+" : ""}${diff} (${patch.correctionReason.trim()})`);
      }
      if (patch.condition) { lot.condition = patch.condition; notes.push(`condition ${patch.condition}`); }
      if (lot.trackingType === "REUSABLE_ASSET") {
        if (patch.inspectionStatus) { lot.inspectionStatus = patch.inspectionStatus; notes.push(`inspection ${patch.inspectionStatus}`); }
        if (patch.maintenanceStatus) { lot.maintenanceStatus = patch.maintenanceStatus; notes.push(`maintenance ${patch.maintenanceStatus}`); }
      }
      lot.version += 1;
      lot.updatedAt = nowIso();
      audit(d, u, "inventory.updated", "InventoryLot", lot.lotId, lot.organizationId, lot.facilityId, `${lot.lotId} at ${f.name}: ${notes.join("; ") || "no change"}.`);
      return lot;
    }),

  listRequirements: () =>
    read((d, u) => {
      const ids = visibleFacilityIds(d, u);
      return d.requirements.filter((r) => ids.has(r.facilityId));
    }),
  createRequirement: (input) =>
    write((d, u) => {
      need(u, "requirement.write");
      const f = facilityFor(d, u, input.facilityId);
      const res = getResource(input.resourceId);
      if (!res) throw invalid("Choose a resource from the catalogue.");
      if (!Number.isInteger(input.quantity) || input.quantity < 1) throw invalid("Quantity must be a whole number of at least 1.");
      if (new Date(input.neededBy) <= new Date()) throw invalid("Needed-by time must be in the future.");
      const r: Requirement = {
        requirementId: nextId(d, "REQ"), organizationId: f.organizationId, facilityId: f.facilityId, resourceId: res.resourceId, category: res.category,
        resourceName: res.name, unit: res.unit, requestedQuantity: input.quantity, remainingQuantity: input.quantity, pledgedQuantity: 0,
        priority: input.priority, requiredAttributes: Object.fromEntries(Object.entries(input.requiredAttributes).filter(([, v]) => v)),
        minCondition: input.minCondition, neededBy: input.neededBy, notes: input.notes.trim(), status: "OPEN", createdBy: u.userId, version: 1, createdAt: nowIso(),
      };
      d.requirements.push(r);
      audit(d, u, "requirement.created", "Requirement", r.requirementId, r.organizationId, r.facilityId, `${f.name} requested ${r.requestedQuantity} ${r.unit} of ${r.resourceName.toLowerCase()} (${r.priority.toLowerCase()}).`);
      return r;
    }),
  cancelRequirement: (requirementId) =>
    write((d, u) => {
      need(u, "requirement.write");
      const r = d.requirements.find((x) => x.requirementId === requirementId);
      if (!r) throw notFound("Requirement");
      facilityFor(d, u, r.facilityId);
      if (r.status === "FULFILLED" || r.status === "CANCELLED") throw conflict("INVALID_STATE_TRANSITION", `Requirement is already ${r.status.toLowerCase()}.`);
      if (r.pledgedQuantity > 0) throw conflict("INVALID_STATE_TRANSITION", "Stock is reserved or in transit for this requirement. Cancel the transfer first.");
      r.status = "CANCELLED";
      r.version += 1;
      audit(d, u, "requirement.cancelled", "Requirement", r.requirementId, r.organizationId, r.facilityId, `${r.requirementId} cancelled.`);
      return r;
    }),

  /** Preview: reads only. Nothing is reserved or changed. */
  previewAllocation: () =>
    read((d, u) => {
      need(u, "allocation.plan");
      const org = d.organizations.find((o) => o.organizationId === u.organizationId);
      if (!org) throw forbidden();
      const planId = `PLN-${Date.now().toString(36).toUpperCase()}`;
      return generatePlan(
        d.requirements.filter((r) => r.organizationId === org.organizationId),
        d.lots.filter((l) => l.organizationId === org.organizationId),
        { now: new Date(), facilities: new Map(d.facilities.map((f) => [f.facilityId, f])), maxTransferKm: org.configuration.maxTransferKm },
        planId,
      );
    }),
  commitAllocation: (body) =>
    write((d, u) => {
      need(u, "allocation.commit");
      if (!body.matches.length) throw invalid("The plan has no matches to commit.");
      // Revalidate everything against current data before any change.
      const lotQty = new Map<string, number>();
      const reqQty = new Map<string, number>();
      for (const m of body.matches) {
        const lot = d.lots.find((l) => l.lotId === m.lotId);
        const req = d.requirements.find((r) => r.requirementId === m.requirementId);
        if (!lot || !req) throw notFound("Lot or requirement in this plan");
        if (lot.organizationId !== u.organizationId || req.organizationId !== u.organizationId) throw forbidden("This plan contains records outside your organization.");
        if (lot.version !== m.lotVersion) throw conflict("STALE_VERSION", `${lot.lotId} (${lot.resourceName}) changed after this plan was generated. Regenerate the plan.`, { lotId: lot.lotId });
        if (req.version !== m.requirementVersion) throw conflict("STALE_VERSION", `${req.requirementId} changed after this plan was generated. Regenerate the plan.`, { requirementId: req.requirementId });
        if (req.status === "CANCELLED" || req.status === "FULFILLED") throw conflict("INVALID_STATE_TRANSITION", `${req.requirementId} is ${req.status.toLowerCase()}.`);
        const dest = d.facilities.find((f) => f.facilityId === m.destinationFacilityId);
        if (!dest || dest.operationalStatus === "TEMPORARILY_CLOSED") throw conflict("FACILITY_NOT_OPERATIONAL", "The destination facility is closed.");
        lotQty.set(lot.lotId, (lotQty.get(lot.lotId) ?? 0) + m.quantity);
        reqQty.set(req.requirementId, (reqQty.get(req.requirementId) ?? 0) + m.quantity);
      }
      for (const [lotId, qty] of lotQty) {
        const lot = d.lots.find((l) => l.lotId === lotId);
        if (!lot || lot.availableQuantity < qty) throw conflict("INSUFFICIENT_STOCK", `${lotId} no longer has ${qty} available.`, { lotId, available: lot?.availableQuantity ?? 0, requested: qty });
      }
      for (const [reqId, qty] of reqQty) {
        const req = d.requirements.find((r) => r.requirementId === reqId);
        if (!req || req.remainingQuantity - req.pledgedQuantity < qty) throw conflict("STALE_VERSION", `${reqId} needs less than this plan allocates. Regenerate the plan.`);
      }
      // Apply: one transfer per source → destination pair, created already RESERVED.
      const allocationId = nextId(d, "ALC");
      const ts = nowIso();
      const groups = new Map<string, typeof body.matches>();
      for (const m of body.matches) {
        const k = `${m.sourceFacilityId}>${m.destinationFacilityId}`;
        groups.set(k, [...(groups.get(k) ?? []), m]);
      }
      const transferIds: string[] = [];
      for (const ms of groups.values()) {
        const first = ms[0];
        if (!first) continue;
        const t: Transfer = {
          transferId: nextId(d, "TRF"), organizationId: u.organizationId ?? "", sourceFacilityId: first.sourceFacilityId, destinationFacilityId: first.destinationFacilityId,
          items: ms.map((m) => ({ lotId: m.lotId, resourceId: d.lots.find((l) => l.lotId === m.lotId)?.resourceId ?? "", resourceName: m.resourceName, unit: m.unit, quantity: m.quantity, receivedQuantity: null, requirementId: m.requirementId, reservationId: null })),
          status: "RESERVED", initiatedBy: u.userId, approvedBy: u.userId, dispatchedBy: null, receivedBy: null, assignedVolunteerId: null, volunteerAccepted: false,
          collectionDeadline: new Date(Date.now() + 24 * 3_600_000).toISOString(), instructions: `Created from allocation ${allocationId}.`, discrepancyNote: "", allocationId, version: 1, createdAt: ts, updatedAt: ts,
        };
        reserveTransferStock(d, u, t);
        d.transfers.push(t);
        transferIds.push(t.transferId);
        audit(d, u, "transfer.reserved", "Transfer", t.transferId, t.organizationId, t.destinationFacilityId, `${t.transferId} reserved from allocation ${allocationId}.`);
      }
      const allocation = { allocationId, organizationId: u.organizationId ?? "", matches: body.matches, transferIds, createdBy: u.userId, createdAt: ts };
      d.allocations.push(allocation);
      audit(d, u, "allocation.committed", "Allocation", allocationId, allocation.organizationId, null, `Allocation ${allocationId} committed: ${body.matches.length} matches, ${transferIds.length} transfers reserved.`);
      return allocation;
    }, { key: body.idempotencyKey, hash: JSON.stringify(body.matches.map((m) => [m.lotId, m.requirementId, m.quantity])) }),
  listAllocations: () => read((d, u) => d.allocations.filter((a) => canSeeOrganization(u, a.organizationId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))),

  listTransfers: () =>
    read((d, u) => {
      const ids = visibleFacilityIds(d, u);
      return d.transfers
        .filter((t) => (u.role === "FIELD_VOLUNTEER" ? t.assignedVolunteerId === u.userId : ids.has(t.sourceFacilityId) || ids.has(t.destinationFacilityId)))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }),
  createTransfer: (input) =>
    write((d, u) => {
      need(u, "transfer.create");
      const src = facilityFor(d, u, input.sourceFacilityId);
      const dst = d.facilities.find((f) => f.facilityId === input.destinationFacilityId);
      if (!dst || dst.organizationId !== src.organizationId) throw invalid("Destination must be a facility in the same organization.");
      if (dst.facilityId === src.facilityId) throw invalid("Source and destination must differ.");
      if (!input.items.length) throw invalid("Add at least one resource.");
      const items = input.items.map((it) => {
        const lot = d.lots.find((l) => l.lotId === it.lotId);
        if (!lot || lot.facilityId !== src.facilityId) throw invalid(`${it.lotId} is not held at ${src.name}.`);
        if (!Number.isInteger(it.quantity) || it.quantity < 1) throw invalid("Quantities must be whole numbers of at least 1.");
        if (it.quantity > lot.availableQuantity) throw conflict("INSUFFICIENT_STOCK", `${lot.lotId} has ${lot.availableQuantity} ${lot.unit} available.`);
        return { lotId: lot.lotId, resourceId: lot.resourceId, resourceName: lot.resourceName, unit: lot.unit, quantity: it.quantity, receivedQuantity: null, requirementId: it.requirementId, reservationId: null };
      });
      const ts = nowIso();
      const t: Transfer = {
        transferId: nextId(d, "TRF"), organizationId: src.organizationId, sourceFacilityId: src.facilityId, destinationFacilityId: dst.facilityId, items,
        status: input.submit ? "SUBMITTED" : "DRAFT", initiatedBy: u.userId, approvedBy: null, dispatchedBy: null, receivedBy: null, assignedVolunteerId: null, volunteerAccepted: false,
        collectionDeadline: input.collectionDeadline, instructions: input.instructions.trim(), discrepancyNote: "", allocationId: null, version: 1, createdAt: ts, updatedAt: ts,
      };
      d.transfers.push(t);
      audit(d, u, "transfer.created", "Transfer", t.transferId, t.organizationId, t.destinationFacilityId, `${t.transferId} ${input.submit ? "submitted" : "drafted"}: ${src.name} → ${dst.name}.`);
      return t;
    }),
  updateTransferStatus: (transferId, body) =>
    write((d, u) => {
      const t = d.transfers.find((x) => x.transferId === transferId);
      if (!t) throw notFound("Transfer");
      const mine = u.role === "FIELD_VOLUNTEER" ? t.assignedVolunteerId === u.userId : visibleFacilityIds(d, u).has(t.sourceFacilityId) || visibleFacilityIds(d, u).has(t.destinationFacilityId);
      if (!mine) throw forbidden("You do not have access to this transfer.");
      const to = body.status;
      if (to === "RECEIVED" || to === "PARTIALLY_RECEIVED") throw invalid("Receipt is confirmed by the receiving facility with counted quantities.");
      assertTransferTransition(t.status, to);
      const required: Action =
        to === "SUBMITTED" ? "transfer.create" : to === "APPROVED" ? "transfer.approve" : to === "RESERVED" ? "transfer.dispatch"
        : to === "PICKED_UP" || to === "IN_TRANSIT" ? "transfer.carry" : to === "CANCELLED" ? "transfer.dispatch" : "transfer.carry";
      if (!can(u, required) && !((to === "PICKED_UP" || to === "IN_TRANSIT" || to === "FAILED") && can(u, "transfer.dispatch"))) throw forbidden();
      if (u.role === "FIELD_VOLUNTEER" && !t.volunteerAccepted) throw conflict("INVALID_STATE_TRANSITION", "Accept the task before updating its status.");
      if (to === "APPROVED") t.approvedBy = u.userId;
      if (to === "RESERVED") reserveTransferStock(d, u, t);
      if (to === "PICKED_UP") t.dispatchedBy = u.userId;
      if (to === "CANCELLED" || to === "FAILED") releaseTransferStock(d, t);
      t.status = to;
      t.version += 1;
      t.updatedAt = nowIso();
      audit(d, u, `transfer.${to.toLowerCase()}`, "Transfer", t.transferId, t.organizationId, t.destinationFacilityId, `${t.transferId} is now ${to.replaceAll("_", " ").toLowerCase()}.`);
      return t;
    }, { key: body.idempotencyKey, hash: JSON.stringify([transferId, body.status]) }),
  assignVolunteer: (transferId, userId) =>
    write((d, u) => {
      need(u, "transfer.dispatch");
      const t = d.transfers.find((x) => x.transferId === transferId);
      if (!t) throw notFound("Transfer");
      facilityFor(d, u, t.sourceFacilityId);
      const v = d.users.find((x) => x.userId === userId);
      if (!v || v.role !== "FIELD_VOLUNTEER" || v.organizationId !== t.organizationId) throw invalid("Choose a field volunteer from this organization.");
      if (["RECEIVED", "PARTIALLY_RECEIVED", "FAILED", "CANCELLED"].includes(t.status)) throw conflict("INVALID_STATE_TRANSITION", "This transfer is already closed.");
      t.assignedVolunteerId = userId;
      t.volunteerAccepted = false;
      t.version += 1;
      t.updatedAt = nowIso();
      audit(d, u, "transfer.assigned", "Transfer", t.transferId, t.organizationId, t.destinationFacilityId, `${t.transferId} assigned to ${v.name}.`);
      return t;
    }),
  acceptTransferTask: (transferId) =>
    write((d, u) => {
      const t = d.transfers.find((x) => x.transferId === transferId);
      if (!t) throw notFound("Transfer");
      if (t.assignedVolunteerId !== u.userId) throw forbidden("This task is not assigned to you.");
      t.volunteerAccepted = true;
      t.version += 1;
      t.updatedAt = nowIso();
      audit(d, u, "transfer.accepted", "Transfer", t.transferId, t.organizationId, t.destinationFacilityId, `${u.name} accepted ${t.transferId}.`);
      return t;
    }),
  receiveTransfer: (transferId, body) =>
    write((d, u) => {
      need(u, "transfer.receive");
      const t = d.transfers.find((x) => x.transferId === transferId);
      if (!t) throw notFound("Transfer");
      const dest = facilityFor(d, u, t.destinationFacilityId); // only the receiving side can confirm
      if (t.status === "RECEIVED" || t.status === "PARTIALLY_RECEIVED") throw conflict("TRANSFER_ALREADY_RECEIVED", `${t.transferId} was already confirmed as received.`);
      if (t.status !== "IN_TRANSIT") throw conflict("INVALID_STATE_TRANSITION", "Only a transfer in transit can be received.");
      let partial = false;
      const ts = nowIso();
      for (const it of t.items) {
        const got = body.received[it.lotId];
        if (got === undefined || !Number.isInteger(got) || got < 0 || got > it.quantity) throw invalid(`Enter a received quantity between 0 and ${it.quantity} for ${it.resourceName}.`);
        if (got < it.quantity) partial = true;
        it.receivedQuantity = got;
        const src = d.lots.find((l) => l.lotId === it.lotId);
        if (src) {
          src.reservedQuantity -= it.quantity;
          src.allocatedQuantity += it.quantity;
          src.version += 1;
          src.updatedAt = ts;
          if (got > 0) {
            d.lots.push({
              ...structuredClone(src), lotId: nextId(d, "LOT"), facilityId: dest.facilityId, totalQuantity: got, availableQuantity: got, reservedQuantity: 0, allocatedQuantity: 0,
              source: "TRANSFER_RECEIPT", sourceNote: `Received from ${t.transferId}`, version: 1, createdAt: ts, updatedAt: ts,
            });
          }
        }
        const rsv = d.reservations.find((r) => r.reservationId === it.reservationId);
        if (rsv) rsv.status = "CONSUMED";
        const req = it.requirementId ? d.requirements.find((r) => r.requirementId === it.requirementId) : undefined;
        if (req) {
          req.pledgedQuantity = Math.max(0, req.pledgedQuantity - it.quantity);
          req.remainingQuantity = Math.max(0, req.remainingQuantity - got);
          touchRequirement(req);
        }
      }
      if (partial && !body.note.trim()) throw invalid("Describe the discrepancy when fewer items arrive than were sent.");
      t.status = partial ? "PARTIALLY_RECEIVED" : "RECEIVED";
      t.receivedBy = u.userId;
      t.discrepancyNote = body.note.trim();
      t.version += 1;
      t.updatedAt = ts;
      audit(d, u, "transfer.received", "Transfer", t.transferId, t.organizationId, t.destinationFacilityId, `${t.transferId} ${partial ? "partially received" : "received in full"} at ${dest.name}.`);
      return t;
    }, { key: body.idempotencyKey, hash: JSON.stringify([transferId, body.received]) }),

  listUtilities: () => read((d, u) => utilityStates(d, d.facilities.filter((f) => canSeeFacility(u, f)))),
  reportUtility: (facilityId, body) =>
    write((d, u) => {
      need(u, "utility.report");
      const f = facilityFor(d, u, facilityId);
      if (body.status === "UNKNOWN") throw invalid("Report what you verified; unknown is only used when nothing was reported.");
      if (body.incidentId && !d.incidents.some((i) => i.incidentId === body.incidentId && i.facilityId === facilityId)) throw invalid("The linked incident does not belong to this facility.");
      d.utilityReports.push({ reportId: nextId(d, "UTL"), facilityId, organizationId: f.organizationId, utilityType: body.utilityType, status: body.status, verifiedAt: nowIso(), reportedBy: u.userId, notes: body.notes.trim(), incidentId: body.incidentId });
      audit(d, u, "utility.reported", "Facility", facilityId, f.organizationId, facilityId, `${body.utilityType.replaceAll("_", " ").toLowerCase()} reported ${body.status.replaceAll("_", " ").toLowerCase()} at ${f.name}.`);
      const state = utilityStates(d, [f]).find((s) => s.utilityType === body.utilityType);
      if (!state) throw notFound("Utility");
      return state;
    }),

  listIncidents: () =>
    read((d, u) => {
      const ids = visibleFacilityIds(d, u);
      return d.incidents.filter((i) => ids.has(i.facilityId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }),
  createIncident: (input) =>
    write((d, u) => {
      need(u, "incident.create");
      const f = facilityFor(d, u, input.facilityId);
      if (input.description.trim().length < 10) throw invalid("Describe the problem in at least 10 characters.");
      const ts = nowIso();
      const i = {
        incidentId: nextId(d, "INC"), organizationId: f.organizationId, facilityId: f.facilityId, category: input.category, severity: input.severity,
        description: input.description.trim(), reporterId: u.userId, assigneeId: null, createdAt: ts, dueAt: input.dueAt, status: "OPEN" as const,
        resolutionNotes: "", resolvedAt: null, escalated: false, version: 1, updatedAt: ts,
      };
      d.incidents.push(i);
      audit(d, u, "incident.opened", "Incident", i.incidentId, i.organizationId, i.facilityId, `${i.incidentId} opened at ${f.name}: ${input.category.replaceAll("_", " ").toLowerCase()} (${input.severity.toLowerCase()}).`);
      return i;
    }),
  updateIncident: (incidentId, patch) =>
    write((d, u) => {
      const i = d.incidents.find((x) => x.incidentId === incidentId);
      if (!i) throw notFound("Incident");
      const f = facilityFor(d, u, i.facilityId);
      const manager = can(u, "incident.manage");
      const worker = can(u, "incident.work") && (i.assigneeId === u.userId || u.role === "FACILITY_MANAGER");
      if (!manager && !worker && !(can(u, "incident.work") && patch.status === "ACKNOWLEDGED")) throw forbidden("Only the assignee or a manager can update this incident.");
      if (patch.escalate) {
        i.escalated = true;
        audit(d, u, "incident.escalated", "Incident", i.incidentId, i.organizationId, i.facilityId, `${i.incidentId} escalated to the network coordinator.`);
      }
      if (patch.assigneeId) {
        if (!manager) throw forbidden("Only a manager or coordinator can assign incidents.");
        const a = d.users.find((x) => x.userId === patch.assigneeId);
        if (!a || a.organizationId !== i.organizationId) throw invalid("Choose a staff member from this organization.");
        i.assigneeId = a.userId;
      }
      if (patch.resolutionNotes !== undefined) i.resolutionNotes = patch.resolutionNotes.trim();
      if (patch.status && patch.status !== i.status) {
        assertIncidentTransition(i.status, patch.status);
        if (patch.status === "ASSIGNED" && !i.assigneeId) throw invalid("Choose who is responsible before marking the incident assigned.");
        if (patch.status === "RESOLVED" && i.resolutionNotes.length < 5) throw invalid("Resolution notes are required to resolve an incident.");
        if (patch.status === "VERIFIED" || patch.status === "CLOSED") {
          if (!manager) throw forbidden("Verification and closure are done by a manager or coordinator.");
          if (patch.status === "VERIFIED" && i.assigneeId === u.userId) throw forbidden("The person who resolved the incident cannot verify it.");
        }
        if (patch.status === "RESOLVED") i.resolvedAt = nowIso();
        if (patch.status === "IN_PROGRESS" && i.status === "RESOLVED") i.resolvedAt = null;
        i.status = patch.status;
        audit(d, u, `incident.${patch.status.toLowerCase()}`, "Incident", i.incidentId, i.organizationId, i.facilityId, `${i.incidentId} at ${f.name} is now ${patch.status.replaceAll("_", " ").toLowerCase()}.`);
      }
      i.version += 1;
      i.updatedAt = nowIso();
      return i;
    }, patch.idempotencyKey ? { key: patch.idempotencyKey, hash: JSON.stringify([incidentId, patch.status, patch.assigneeId, patch.resolutionNotes, patch.escalate]) } : undefined),

  listHandoffs: () =>
    read((d, u) => {
      const ids = visibleFacilityIds(d, u);
      return d.handoffs.filter((h) => ids.has(h.facilityId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }),
  createHandoff: (input) =>
    write((d, u) => {
      need(u, "handoff.write");
      const f = facilityFor(d, u, input.facilityId);
      if (input.facilityCondition.trim().length < 10) throw invalid("Describe the current facility condition.");
      const h = {
        handoffId: nextId(d, "HND"), organizationId: f.organizationId, facilityId: f.facilityId, shiftLabel: input.shiftLabel, createdBy: u.userId, createdAt: nowIso(),
        facilityCondition: input.facilityCondition.trim(), unresolvedIncidentIds: input.unresolvedIncidentIds, pendingTransferIds: input.pendingTransferIds,
        capacityNotes: input.capacityNotes.trim(), outstandingTasks: input.outstandingTasks.map((t) => t.trim()).filter(Boolean), instructions: input.instructions.trim(),
        status: "PENDING_REVIEW" as const, reviewedBy: null, acknowledgedAt: null,
      };
      d.handoffs.push(h);
      audit(d, u, "handoff.created", "Handoff", h.handoffId, h.organizationId, h.facilityId, `${h.shiftLabel} handoff recorded at ${f.name}; awaiting review.`);
      return h;
    }),
  acknowledgeHandoff: (handoffId) =>
    write((d, u) => {
      need(u, "handoff.write");
      const h = d.handoffs.find((x) => x.handoffId === handoffId);
      if (!h) throw notFound("Handoff");
      const f = facilityFor(d, u, h.facilityId);
      if (h.status === "ACKNOWLEDGED") throw conflict("INVALID_STATE_TRANSITION", "This handoff was already acknowledged.");
      if (h.createdBy === u.userId) throw forbidden("Incoming staff must acknowledge a handoff — not the person who wrote it.");
      h.status = "ACKNOWLEDGED";
      h.reviewedBy = u.userId;
      h.acknowledgedAt = nowIso();
      audit(d, u, "handoff.acknowledged", "Handoff", h.handoffId, h.organizationId, h.facilityId, `${h.shiftLabel} handoff acknowledged at ${f.name}.`);
      return h;
    }),

  listStaff: () =>
    read((d, u) => {
      if (u.role === "PLATFORM_ADMIN") return d.users;
      return d.users.filter((x) => x.organizationId === u.organizationId);
    }),
  listShifts: () =>
    read((d, u) => {
      const ids = visibleFacilityIds(d, u);
      return d.shifts.filter((s) => ids.has(s.facilityId));
    }),
  listAudit: () =>
    read((d, u) => {
      const ids = visibleFacilityIds(d, u);
      return d.audit
        .filter((a) => (u.role === "PLATFORM_ADMIN" ? true : a.organizationId === u.organizationId && (!a.facilityId || ids.has(a.facilityId))))
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
        .slice(0, 200);
    }),

  dashboard: () => read((d, u) => computeDashboard(dataset(d, u), new Date())),
  analytics: (filters) =>
    read((d, u) => {
      need(u, "analytics.view");
      return computeAnalytics(dataset(d, u), filters, new Date());
    }),
  winterReadiness: () =>
    read((d, u) => {
      const ds = dataset(d, u);
      return ds.facilities.flatMap((f) => {
        const org = d.organizations.find((o) => o.organizationId === f.organizationId);
        return org ? [facilityReadiness(f, org, ds.lots, ds.utilities, ds.incidents, ds.requirements, new Date())] : [];
      });
    }),
};

