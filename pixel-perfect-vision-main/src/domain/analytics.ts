import { availableBeds } from "./capacity";
import { categoryName } from "./catalogue";
import { isIncidentOpen, isTransferActive } from "./workflows";
import type {
  AuditEvent,
  Facility,
  FacilityStatus,
  Handoff,
  Incident,
  InventoryLot,
  OccupancyEvent,
  Requirement,
  Transfer,
  UtilityState,
} from "./types";

/** Everything the read models need. Already scoped to what the caller may see. */
export interface Dataset {
  facilities: Facility[];
  lots: InventoryLot[];
  requirements: Requirement[];
  transfers: Transfer[];
  incidents: Incident[];
  handoffs: Handoff[];
  utilities: UtilityState[];
  occupancyEvents: OccupancyEvent[];
  audit: AuditEvent[];
  staleHours: number;
}

export interface PriorityAction {
  id: string;
  kind: "CAPACITY" | "STALE_REPORT" | "SHORTAGE" | "MAINTENANCE" | "TRANSFER" | "UTILITY";
  severity: "critical" | "warning";
  title: string;
  detail: string;
  to: "/facilities/$facilityId" | "/allocations" | "/incidents" | "/transfers" | "/utilities";
  facilityId: string | null;
}

export interface NetworkDashboard {
  metrics: {
    totalShelters: number;
    operationalShelters: number;
    totalBeds: number;
    occupied: number;
    available: number;
    reserved: number;
    openShortages: number;
    criticalIncidents: number;
    pendingTransfers: number;
  };
  priorityActions: PriorityAction[];
  generatedAt: string;
}

const isOpenReq = (r: Requirement) => r.status === "OPEN" || r.status === "PARTIALLY_FULFILLED";

export function computeDashboard(d: Dataset, now: Date): NetworkDashboard {
  const sum = (f: (x: Facility) => number) => d.facilities.reduce((n, x) => n + f(x), 0);
  const actions: PriorityAction[] = [];
  for (const f of d.facilities) {
    const free = availableBeds(f.capacity);
    const usable = f.capacity.total - f.capacity.outOfService;
    if (usable > 0 && free / usable <= 0.1) {
      actions.push({
        id: `cap-${f.facilityId}`,
        kind: "CAPACITY",
        severity: free === 0 ? "critical" : "warning",
        title: free === 0 ? `${f.name} is full` : `${f.name} is approaching capacity`,
        detail: `${free} of ${usable} usable places available.`,
        to: "/facilities/$facilityId",
        facilityId: f.facilityId,
      });
    }
    const age = (now.getTime() - new Date(f.lastReportedAt).getTime()) / 3_600_000;
    if (age > d.staleHours) {
      actions.push({
        id: `stale-${f.facilityId}`,
        kind: "STALE_REPORT",
        severity: "warning",
        title: `Occupancy report is stale at ${f.name}`,
        detail: `Last reported ${Math.round(age)} hours ago; the limit is ${d.staleHours} hours.`,
        to: "/facilities/$facilityId",
        facilityId: f.facilityId,
      });
    }
  }
  const name = (id: string) => d.facilities.find((f) => f.facilityId === id)?.name ?? id;
  for (const r of d.requirements.filter((x) => isOpenReq(x) && x.priority === "CRITICAL")) {
    actions.push({
      id: `req-${r.requirementId}`,
      kind: "SHORTAGE",
      severity: "critical",
      title: `Critical shortage: ${r.resourceName} at ${name(r.facilityId)}`,
      detail: `${r.remainingQuantity} ${r.unit} still needed by ${r.neededBy.slice(0, 10)}.`,
      to: "/allocations",
      facilityId: r.facilityId,
    });
  }
  for (const u of d.utilities.filter((x) => x.status === "UNAVAILABLE")) {
    actions.push({
      id: `utl-${u.facilityId}-${u.utilityType}`,
      kind: "UTILITY",
      severity: "critical",
      title: `${u.utilityType.replaceAll("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase())} unavailable at ${name(u.facilityId)}`,
      detail: u.notes || "Reported unavailable.",
      to: "/utilities",
      facilityId: u.facilityId,
    });
  }
  for (const i of d.incidents.filter((x) => isIncidentOpen(x.status) && new Date(x.dueAt) < now)) {
    actions.push({
      id: `inc-${i.incidentId}`,
      kind: "MAINTENANCE",
      severity: i.severity === "CRITICAL" ? "critical" : "warning",
      title: `Overdue: ${i.incidentId} at ${name(i.facilityId)}`,
      detail: i.description,
      to: "/incidents",
      facilityId: i.facilityId,
    });
  }
  for (const t of d.transfers.filter((x) => isTransferActive(x.status) && new Date(x.collectionDeadline) < now)) {
    actions.push({
      id: `trf-${t.transferId}`,
      kind: "TRANSFER",
      severity: "warning",
      title: `Transfer ${t.transferId} not yet received`,
      detail: `${name(t.sourceFacilityId)} → ${name(t.destinationFacilityId)}, status ${t.status.replaceAll("_", " ").toLowerCase()}.`,
      to: "/transfers",
      facilityId: t.destinationFacilityId,
    });
  }
  actions.sort((a, b) => (a.severity === b.severity ? a.id.localeCompare(b.id) : a.severity === "critical" ? -1 : 1));

  return {
    metrics: {
      totalShelters: d.facilities.length,
      operationalShelters: d.facilities.filter((f) => f.operationalStatus === "OPERATIONAL" || f.operationalStatus === "FULL").length,
      totalBeds: sum((f) => f.capacity.total),
      occupied: sum((f) => f.capacity.occupied),
      available: sum((f) => availableBeds(f.capacity)),
      reserved: sum((f) => f.capacity.reserved),
      openShortages: d.requirements.filter(isOpenReq).length,
      criticalIncidents: d.incidents.filter((i) => isIncidentOpen(i.status) && i.severity === "CRITICAL").length,
      pendingTransfers: d.transfers.filter((t) => isTransferActive(t.status)).length,
    },
    priorityActions: actions,
    generatedAt: now.toISOString(),
  };
}

export interface AnalyticsFilters {
  days: number;
  organizationId: string | null;
  facilityId: string | null;
  category: string | null;
}

export interface Analytics {
  capacityOverTime: { day: string; occupied: number; available: number }[];
  shortagesByCategory: { category: string; remaining: number; requirements: number }[];
  fulfillment: { status: string; count: number }[];
  transferCompletion: { status: string; count: number }[];
  incidentResolution: { category: string; hours: number; incidents: number }[];
  statusTrend: ({ day: string } & Record<FacilityStatus, number>)[];
  utilityAvailability: { status: string; count: number }[];
  handoffs: { acknowledged: number; pending: number };
  totals: { operational: number; facilities: number; unmetQuantity: number; receivedTransfers: number; resolvedIncidents: number };
  basis: string;
}

const DAY = 86_400_000;
const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);
const countBy = <T,>(items: T[], key: (x: T) => string) => {
  const m = new Map<string, number>();
  for (const i of items) m.set(key(i), (m.get(key(i)) ?? 0) + 1);
  return [...m.entries()].map(([status, count]) => ({ status, count }));
};

export function computeAnalytics(all: Dataset, f: AnalyticsFilters, now: Date): Analytics {
  let d = all;
  if (f.organizationId) {
    const ids = new Set(all.facilities.filter((x) => x.organizationId === f.organizationId).map((x) => x.facilityId));
    d = {
      ...all,
      facilities: all.facilities.filter((x) => ids.has(x.facilityId)),
      requirements: all.requirements.filter((x) => ids.has(x.facilityId)),
      transfers: all.transfers.filter((x) => ids.has(x.sourceFacilityId)),
      incidents: all.incidents.filter((x) => ids.has(x.facilityId)),
      handoffs: all.handoffs.filter((x) => ids.has(x.facilityId)),
      utilities: all.utilities.filter((x) => ids.has(x.facilityId)),
    };
  }
  const inFac = <T extends { facilityId: string }>(x: T) => !f.facilityId || x.facilityId === f.facilityId;
  const facilities = d.facilities.filter(inFac);
  const since = now.getTime() - f.days * DAY;
  const days: number[] = [];
  for (let i = f.days - 1; i >= 0; i--) days.push(now.getTime() - i * DAY);

  // Capacity over time: last recorded capacity per facility at the end of each day.
  const capacityOverTime = days.map((end) => {
    let occupied = 0;
    let available = 0;
    for (const fac of facilities) {
      const last = d.occupancyEvents
        .filter((e) => e.facilityId === fac.facilityId && new Date(e.at).getTime() <= end)
        .sort((a, b) => a.at.localeCompare(b.at))
        .at(-1);
      if (!last) continue;
      occupied += last.capacityAfter.occupied;
      available += availableBeds(last.capacityAfter);
    }
    return { day: dayKey(end), occupied, available };
  });

  const reqs = d.requirements.filter((r) => inFac(r) && (!f.category || r.category === f.category));
  const shortMap = new Map<string, { remaining: number; requirements: number }>();
  for (const r of reqs.filter(isOpenReq)) {
    const cur = shortMap.get(r.category) ?? { remaining: 0, requirements: 0 };
    shortMap.set(r.category, { remaining: cur.remaining + r.remainingQuantity, requirements: cur.requirements + 1 });
  }
  const shortagesByCategory = [...shortMap.entries()].map(([c, v]) => ({ category: categoryName(c), ...v }));

  const transfers = d.transfers.filter(
    (t) => (!f.facilityId || t.sourceFacilityId === f.facilityId || t.destinationFacilityId === f.facilityId) && new Date(t.createdAt).getTime() >= since,
  );
  const incidents = d.incidents.filter((i) => inFac(i) && new Date(i.createdAt).getTime() >= since);
  const resMap = new Map<string, { total: number; n: number }>();
  for (const i of incidents) {
    if (!i.resolvedAt) continue;
    const hours = (new Date(i.resolvedAt).getTime() - new Date(i.createdAt).getTime()) / 3_600_000;
    const cur = resMap.get(i.category) ?? { total: 0, n: 0 };
    resMap.set(i.category, { total: cur.total + hours, n: cur.n + 1 });
  }
  const incidentResolution = [...resMap.entries()].map(([c, v]) => ({
    category: c.replaceAll("_", " ").toLowerCase(),
    hours: Math.round((v.total / v.n) * 10) / 10,
    incidents: v.n,
  }));

  // Status trend: replay recorded status events per facility.
  const statusEvents = d.audit
    .filter((a) => (a.action === "facility.created" || a.action === "facility.status_changed") && a.data?.["status"])
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const statusTrend = days.map((end) => {
    const row = { day: dayKey(end), OPERATIONAL: 0, LIMITED: 0, FULL: 0, TEMPORARILY_CLOSED: 0, UNDER_MAINTENANCE: 0 };
    for (const fac of facilities) {
      const last = statusEvents.filter((e) => e.entityId === fac.facilityId && new Date(e.timestamp).getTime() <= end).at(-1);
      const status = last?.data?.["status"] as FacilityStatus | undefined;
      if (status && status in row) row[status] += 1;
    }
    return row;
  });

  const utilities = d.utilities.filter(inFac);
  const handoffs = d.handoffs.filter(inFac);
  return {
    capacityOverTime,
    shortagesByCategory,
    fulfillment: countBy(reqs, (r) => r.status),
    transferCompletion: countBy(transfers, (t) => t.status),
    incidentResolution,
    statusTrend,
    utilityAvailability: countBy(utilities, (u) => (u.stale && u.status !== "UNKNOWN" ? "STALE" : u.status)),
    handoffs: {
      acknowledged: handoffs.filter((h) => h.status === "ACKNOWLEDGED").length,
      pending: handoffs.filter((h) => h.status === "PENDING_REVIEW").length,
    },
    totals: {
      operational: facilities.filter((x) => x.operationalStatus === "OPERATIONAL" || x.operationalStatus === "FULL").length,
      facilities: facilities.length,
      unmetQuantity: reqs.filter(isOpenReq).reduce((n, r) => n + r.remainingQuantity, 0),
      receivedTransfers: transfers.filter((t) => t.status === "RECEIVED" || t.status === "PARTIALLY_RECEIVED").length,
      resolvedIncidents: incidents.filter((i) => i.resolvedAt).length,
    },
    basis: "Computed from recorded occupancy events, requirements, transfers, incidents, utility reports and handoffs.",
  };
}
