import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Plus } from "lucide-react";
import { useState } from "react";
import { CapacityBar, DataTable, EmptyState, Metric, Mono, PageHeader, Panel, StaleNote, StatusBadge, type Column } from "@/components/common/ui";
import { CapacityBreakdown, OccupancyForm, OccupancyHistory, ReservationList, StatusControl } from "@/components/features/capacity";
import { IncidentCreateDialog, UtilityReportDialog } from "@/components/features/dialogs";
import { Button } from "@/components/ui/button";
import { availableBeds } from "@/domain/capacity";
import { categoryName } from "@/domain/catalogue";
import { isIncidentOpen } from "@/domain/workflows";
import { FACILITY_TYPE_LABEL, INCIDENT_CATEGORY_LABEL, ROLE_LABEL, UTILITY_LABEL, type Incident, type InventoryLot, type UtilityState, type UtilityType } from "@/domain/types";
import { useCan } from "@/hooks/use-me";
import { fmtDateTime, timeAgo } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";
import { q } from "@/services/api/queries";

const TABS = [["overview", "Overview"], ["capacity", "Capacity"], ["resources", "Resources"], ["utilities", "Utilities"], ["incidents", "Incidents"], ["staff", "Staff and shifts"], ["activity", "Activity history"]] as const;
type Tab = (typeof TABS)[number][0];

export const Route = createFileRoute("/_authenticated/facilities/$facilityId")({
  validateSearch: (s: Record<string, unknown>): { tab?: string } => (typeof s["tab"] === "string" ? { tab: s["tab"] } : {}),
  head: ({ params }) => pageHead(`Facility ${params.facilityId}`, "Facility workspace: capacity, resources, utilities, incidents, staff and activity."),
  loader: ({ context: { queryClient: c }, params }) =>
    Promise.all([c.ensureQueryData(q.facility(params.facilityId)), c.ensureQueryData(q.occupancy(params.facilityId)), c.ensureQueryData(q.lots()), c.ensureQueryData(q.utilities()), c.ensureQueryData(q.incidents()), c.ensureQueryData(q.shifts()), c.ensureQueryData(q.reservations()), c.ensureQueryData(q.requirements())]),
  component: FacilityWorkspace,
});

function FacilityWorkspace() {
  const { facilityId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const canViewStaff = useCan("staff.view");
  const canViewAudit = useCan("audit.view");
  const visibleTabs = TABS.filter(([key]) => (key !== "staff" || canViewStaff) && (key !== "activity" || canViewAudit));
  const tab: Tab = visibleTabs.some(([k]) => k === search.tab) ? (search.tab as Tab) : "overview";
  const { data: f } = useSuspenseQuery(q.facility(facilityId));
  const { data: events } = useSuspenseQuery(q.occupancy(facilityId));
  const lots = useSuspenseQuery(q.lots()).data.filter((l) => l.facilityId === facilityId);
  const utilities = useSuspenseQuery(q.utilities()).data.filter((u) => u.facilityId === facilityId);
  const allIncidents = useSuspenseQuery(q.incidents()).data;
  const incidents = allIncidents.filter((i) => i.facilityId === facilityId);
  const staff = useQuery({ ...q.staff(), enabled: canViewStaff }).data ?? [];
  const shifts = useSuspenseQuery(q.shifts()).data.filter((s) => s.facilityId === facilityId);
  const audit = (useQuery({ ...q.audit(), enabled: canViewAudit }).data ?? []).filter((a) => a.facilityId === facilityId);
  const reservations = useSuspenseQuery(q.reservations()).data.filter((r) => r.facilityId === facilityId && r.kind === "CAPACITY");
  const requirements = useSuspenseQuery(q.requirements()).data.filter((r) => r.facilityId === facilityId && (r.status === "OPEN" || r.status === "PARTIALLY_FULFILLED"));
  const canReport = useCan("utility.report");
  const canIncident = useCan("incident.create");
  const [utilityDialog, setUtilityDialog] = useState<UtilityType | null>(null);
  const [incidentDialog, setIncidentDialog] = useState(false);

  const open = incidents.filter((i) => isIncidentOpen(i.status));
  const down = utilities.filter((u) => u.status === "UNAVAILABLE" || u.status === "LIMITED");
  const unverified = utilities.filter((u) => u.status === "UNKNOWN" || u.stale);
  const usable = lots.filter((l) => l.availableQuantity > 0);
  const who = (id: string | null) => staff.find((s) => s.userId === id)?.name ?? id ?? "—";

  const lotCols: Column<InventoryLot>[] = [
    { key: "res", header: "Resource", cell: (l) => <><span className="font-medium">{l.resourceName}</span><span className="block text-xs text-muted-foreground">{categoryName(l.category)} · {l.trackingType === "REUSABLE_ASSET" ? "Reusable asset" : "Consumable"}</span></> },
    { key: "lot", header: "Lot", hideBelow: "md", cell: (l) => <Mono>{l.lotId}</Mono> },
    { key: "avail", header: "Available", cell: (l) => <span className="tnum">{l.availableQuantity} <span className="text-muted-foreground">{l.unit}</span></span> },
    { key: "rsv", header: "Reserved", hideBelow: "sm", cell: (l) => <span className="tnum">{l.reservedQuantity}</span> },
    { key: "cond", header: "Condition", cell: (l) => <StatusBadge value={l.condition} /> },
    { key: "exp", header: "Expiry", hideBelow: "lg", cell: (l) => <Mono>{l.expiryAt ? l.expiryAt.slice(0, 10) : "—"}</Mono> },
  ];
  const utilCols: Column<UtilityState>[] = [
    { key: "u", header: "Utility", cell: (u) => <span className="font-medium">{UTILITY_LABEL[u.utilityType]}</span> },
    { key: "s", header: "Status", cell: (u) => <StatusBadge value={u.status} /> },
    { key: "v", header: "Last verified", cell: (u) => u.verifiedAt ? (u.stale ? <StaleNote>{timeAgo(u.verifiedAt)}</StaleNote> : <Mono>{timeAgo(u.verifiedAt)}</Mono>) : <StaleNote>never reported</StaleNote> },
    { key: "n", header: "Notes", hideBelow: "md", cell: (u) => <span className="text-muted-foreground">{u.notes || "—"}{u.incidentId && <Mono className="ml-2">{u.incidentId}</Mono>}</span> },
    { key: "a", header: "", className: "text-right", cell: (u) => canReport ? <Button size="sm" variant="ghost" onClick={() => setUtilityDialog(u.utilityType)}>Report</Button> : null },
  ];
  const incCols: Column<Incident>[] = [
    { key: "id", header: "Incident", cell: (i) => <><Mono className="text-foreground">{i.incidentId}</Mono><span className="block text-xs text-muted-foreground">{INCIDENT_CATEGORY_LABEL[i.category]}</span></> },
    { key: "d", header: "Description", hideBelow: "md", cell: (i) => <span className="line-clamp-2 text-muted-foreground">{i.description}</span> },
    { key: "sev", header: "Severity", cell: (i) => <StatusBadge value={i.severity} /> },
    { key: "st", header: "Status", cell: (i) => <StatusBadge value={i.status} /> },
    { key: "as", header: "Assigned", hideBelow: "lg", cell: (i) => who(i.assigneeId) },
  ];

  return (
    <>
      <Link to="/facilities" className="mb-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" /> All facilities</Link>
      <PageHeader eyebrow={`${FACILITY_TYPE_LABEL[f.facilityType]} · ${f.city}`} title={f.name}
        description={`${f.address} · ${f.schedule}`}
        actions={<><Mono>{f.facilityId}</Mono><StatusBadge value={f.operationalStatus} /></>} />

      <div className="mb-5 overflow-x-auto border-b border-border" role="tablist" aria-label="Facility sections">
        <div className="flex min-w-max gap-1">
          {visibleTabs.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => void navigate({ to: ".", search: { tab: key }, replace: true })}
              className={cn("-mb-px border-b-2 px-3 py-2 text-sm transition-colors", tab === key ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
              {label}{key === "incidents" && open.length > 0 && <span className="ml-1.5 rounded-full bg-danger/20 px-1.5 text-[0.65rem] text-danger">{open.length}</span>}
            </button>
          ))}
        </div>
      </div>

      {tab === "overview" && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Panel variant="glass" title="Current state">
            <div className="grid grid-cols-2 gap-5 sm:grid-cols-3">
              <Metric label="Occupancy" value={f.capacity.occupied} unit={`/ ${f.capacity.total}`} />
              <Metric label="Available beds" value={availableBeds(f.capacity)} tone="ok" hint={f.acceptingPlacements ? "accepting placements" : "not accepting placements"} />
              <Metric label="Open incidents" value={open.length} tone={open.length ? "danger" : undefined} />
              <Metric label="Stock records" value={usable.length} hint="with available quantity" />
              <Metric label="Open requirements" value={requirements.length} tone={requirements.length ? "warn" : undefined} />
              <Metric label="Utilities" value={utilities.filter((u) => u.status === "OPERATIONAL" && !u.stale).length} unit={`/ ${utilities.length} verified working`} />
            </div>
            <CapacityBar {...f.capacity} className="mt-5" />
          </Panel>
          <Panel title="What needs attention">
            <ul className="space-y-2.5 text-sm">
              {down.map((u) => <li key={u.utilityType} className="flex items-start gap-2"><StatusBadge value={u.status} /><span>{UTILITY_LABEL[u.utilityType]}{u.notes && <span className="text-muted-foreground"> — {u.notes}</span>}</span></li>)}
              {unverified.length > 0 && <li><StaleNote>{unverified.length} utilities not verified in the last 24 hours: {unverified.map((u) => UTILITY_LABEL[u.utilityType].toLowerCase()).join(", ")}</StaleNote></li>}
              {open.map((i) => <li key={i.incidentId} className="flex items-start gap-2"><StatusBadge value={i.severity} /><span><Mono>{i.incidentId}</Mono> {i.description}</span></li>)}
              {requirements.map((r) => <li key={r.requirementId} className="flex items-start gap-2"><StatusBadge value={r.priority} /><span>Needs {r.remainingQuantity} {r.unit} of {r.resourceName.toLowerCase()} by {r.neededBy.slice(0, 10)}</span></li>)}
              {!down.length && !unverified.length && !open.length && !requirements.length && <li className="text-muted-foreground">No open incidents, shortages or utility problems are recorded.</li>}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted-foreground">
              <span>Accessibility: {f.accessibility.join(", ") || "none recorded"}</span>
              <span>· On site: {f.amenities.join(", ") || "none recorded"}</span>
              <span>· Manager: {who(f.managerId)}</span>
            </div>
          </Panel>
        </div>
      )}

      {tab === "capacity" && (
        <div className="space-y-5">
          <Panel title="Capacity"><CapacityBreakdown facility={f} /></Panel>
          <Panel title="Record a change" description="Admissions, departures and bed availability."><OccupancyForm facility={f} /></Panel>
          <Panel title="Facility status" description="A status change takes effect only after the server confirms it."><StatusControl key={f.version} facility={f} /></Panel>
          {reservations.length > 0 && <Panel flush title="Reserved places"><ReservationList reservations={reservations} facilityName={() => f.name} /></Panel>}
          <OccupancyHistory events={events} />
        </div>
      )}

      {tab === "resources" && (
        <Panel flush title="Stock held here" actions={<Button asChild size="sm" variant="outline"><Link to="/inventory" search={{ facility: f.facilityId }}>Open in inventory</Link></Button>}>
          <DataTable columns={lotCols} rows={lots} rowKey={(l) => l.lotId} empty={<EmptyState title="No stock registered at this facility" />} />
        </Panel>
      )}

      {tab === "utilities" && (
        <Panel flush title="Utilities" description="Manual reports. A utility with no report is shown as unknown, never as working.">
          <DataTable columns={utilCols} rows={utilities} rowKey={(u) => u.utilityType} />
        </Panel>
      )}

      {tab === "incidents" && (
        <Panel flush title="Incidents" actions={<>{canIncident && <Button size="sm" onClick={() => setIncidentDialog(true)}><Plus /> Report incident</Button>}<Button asChild size="sm" variant="ghost"><Link to="/incidents">Incident workspace</Link></Button></>}>
          <DataTable columns={incCols} rows={incidents} rowKey={(i) => i.incidentId} empty={<EmptyState title="No incidents recorded for this facility" />} />
        </Panel>
      )}

      {tab === "staff" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Panel flush title="Assigned staff">
            <ul className="divide-y divide-border/60">
              {staff.filter((s) => s.facilityIds.includes(facilityId) || s.userId === f.managerId).map((s) => (
                <li key={s.userId} className="flex items-center justify-between gap-3 px-4 py-2.5"><span className="min-w-0"><span className="block truncate text-sm font-medium">{s.name}</span><span className="text-xs text-muted-foreground">{ROLE_LABEL[s.role]}</span></span><StatusBadge value={s.availability} /></li>
              ))}
            </ul>
          </Panel>
          <Panel flush title="Shifts">
            {shifts.length === 0 ? <EmptyState title="No shifts scheduled" /> : (
              <ul className="divide-y divide-border/60">
                {shifts.map((s) => <li key={s.shiftId} className="px-4 py-2.5 text-sm"><span className="font-medium">{who(s.userId)}</span> · {s.label}<Mono className="block">{fmtDateTime(s.startsAt)} → {fmtDateTime(s.endsAt)}</Mono></li>)}
              </ul>
            )}
          </Panel>
        </div>
      )}

      {tab === "activity" && (
        <Panel flush title="Activity history" description="Append-only audit events for this facility">
          {audit.length === 0 ? <EmptyState title="No activity recorded" /> : (
            <ol className="divide-y divide-border/60">
              {audit.map((e) => <li key={e.eventId} className="grid gap-x-4 px-4 py-2.5 sm:grid-cols-[11rem_minmax(0,1fr)_auto]"><Mono>{fmtDateTime(e.timestamp)}</Mono><span className="text-sm">{e.summary}</span><Mono>{e.action} · {who(e.actorId)}</Mono></li>)}
            </ol>
          )}
        </Panel>
      )}

      {utilityDialog && <UtilityReportDialog facilities={[f]} incidents={allIncidents} initial={{ facilityId, utilityType: utilityDialog }} onClose={() => setUtilityDialog(null)} />}
      {incidentDialog && <IncidentCreateDialog facilities={[f]} defaultFacilityId={facilityId} onClose={() => setIncidentDialog(false)} />}
    </>
  );
}
