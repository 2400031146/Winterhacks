import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpCircle, Plus } from "lucide-react";
import { useState } from "react";
import { DataTable, EmptyState, ErrorPanel, Field, Mono, PageHeader, Panel, Select, Spinner, StatusBadge, TextArea, useAction, type Column } from "@/components/common/ui";
import { IncidentCreateDialog } from "@/components/features/dialogs";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { can } from "@/domain/permissions";
import { INCIDENT_TRANSITIONS, isIncidentOpen } from "@/domain/workflows";
import { INCIDENT_CATEGORY_LABEL, INCIDENT_FLOW, PRIORITIES, ROLE_LABEL, type Facility, type Incident, type IncidentStatus, type User } from "@/domain/types";
import { useCan, useMe } from "@/hooks/use-me";
import { fmtDateTime, humanize, timeAgo } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";
import { api, newIdempotencyKey } from "@/services/api";
import { q } from "@/services/api/queries";

export const Route = createFileRoute("/_authenticated/incidents")({
  validateSearch: (s: Record<string, unknown>): { show?: string; facility?: string } => ({
    ...(typeof s["show"] === "string" && s["show"] ? { show: s["show"] } : {}),
    ...(typeof s["facility"] === "string" && s["facility"] ? { facility: s["facility"] } : {}),
  }),
  head: () => pageHead("Incidents and maintenance", "Operational incidents from report to verified closure."),
  loader: ({ context: { queryClient: c } }) => Promise.all([c.ensureQueryData(q.incidents()), c.ensureQueryData(q.facilities())]),
  component: Incidents,
});

function Incidents() {
  const me = useMe();
  const { data: incidents } = useSuspenseQuery(q.incidents());
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const canViewStaff = useCan("staff.view");
  const staff = useQuery({ ...q.staff(), enabled: canViewStaff }).data ?? [];
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const canCreate = useCan("incident.create");
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const show = search.show ?? (me.role === "MAINTENANCE_STAFF" ? "mine" : "open");
  const fname = (id: string) => facilities.find((f) => f.facilityId === id)?.name ?? id;
  const who = (id: string | null) => staff.find((s) => s.userId === id)?.name ?? id ?? "Unassigned";
  const now = Date.now();
  const rows = incidents
    .filter((i) => (show === "all" ? true : show === "mine" ? i.assigneeId === me.userId && i.status !== "CLOSED" : show === "closed" ? !isIncidentOpen(i.status) : isIncidentOpen(i.status)) && (!search.facility || i.facilityId === search.facility))
    .sort((a, b) => PRIORITIES.indexOf(a.severity) - PRIORITIES.indexOf(b.severity) || a.dueAt.localeCompare(b.dueAt));
  const high = incidents.filter((i) => isIncidentOpen(i.status) && (i.severity === "CRITICAL" || i.severity === "HIGH"));
  const open = incidents.find((i) => i.incidentId === openId) ?? null;

  const columns: Column<Incident>[] = [
    { key: "id", header: "Incident", cell: (i) => <><Mono className="text-foreground">{i.incidentId}</Mono><span className="block text-xs text-muted-foreground">{INCIDENT_CATEGORY_LABEL[i.category]}</span></> },
    { key: "fac", header: "Facility", hideBelow: "md", cell: (i) => fname(i.facilityId) },
    { key: "desc", header: "Description", hideBelow: "lg", cell: (i) => <span className="line-clamp-2 max-w-md text-muted-foreground">{i.description}</span> },
    { key: "sev", header: "Severity", cell: (i) => <span className="flex items-center gap-1.5"><StatusBadge value={i.severity} />{i.escalated && <ArrowUpCircle className="size-3.5 text-danger" aria-label="Escalated" />}</span> },
    { key: "as", header: "Assigned", hideBelow: "md", cell: (i) => <span className={cn(!i.assigneeId && "text-warn")}>{who(i.assigneeId)}</span> },
    { key: "due", header: "Due", hideBelow: "sm", cell: (i) => <Mono className={cn(isIncidentOpen(i.status) && new Date(i.dueAt).getTime() < now && "text-danger")}>{timeAgo(i.dueAt)}</Mono> },
    { key: "st", header: "Status", cell: (i) => <StatusBadge value={i.status} /> },
  ];

  return (
    <>
      <PageHeader eyebrow="Operations" title="Incidents and maintenance" description="Nothing resolves itself here: each step is taken by a named person and recorded."
        actions={canCreate && <Button size="sm" onClick={() => setCreating(true)}><Plus /> Report incident</Button>} />
      {high.length > 0 && (
        <section aria-label="High-priority incidents" className="mb-5 grid gap-3 md:grid-cols-2">
          {high.map((i) => (
            <button key={i.incidentId} type="button" onClick={() => setOpenId(i.incidentId)} className={cn("rounded-xl border p-4 text-left transition-colors", i.severity === "CRITICAL" ? "border-danger/50 bg-danger/10 hover:bg-danger/15" : "border-warn/45 bg-warn/10 hover:bg-warn/15")}>
              <span className="flex flex-wrap items-center gap-2"><StatusBadge value={i.severity} /><Mono>{i.incidentId}</Mono><StatusBadge value={i.status} /><span className="ml-auto text-xs text-muted-foreground">due {timeAgo(i.dueAt)}</span></span>
              <span className="mt-2 block text-sm font-medium">{INCIDENT_CATEGORY_LABEL[i.category]} · {fname(i.facilityId)}</span>
              <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{i.description}</span>
            </button>
          ))}
        </section>
      )}
      <Panel flush>
        <div className="grid gap-2 border-b border-border/70 p-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select value={show} onChange={(e) => void navigate({ to: ".", search: (p) => ({ ...p, show: e.target.value }), replace: true })} aria-label="Show"><option value="open">Open incidents</option><option value="mine">Assigned to me</option><option value="closed">Resolved and closed</option><option value="all">All incidents</option></Select>
          <Select value={search.facility ?? ""} onChange={(e) => void navigate({ to: ".", search: (p) => ({ ...p, facility: e.target.value }), replace: true })} aria-label="Facility"><option value="">All facilities</option>{facilities.map((f) => <option key={f.facilityId} value={f.facilityId}>{f.name}</option>)}</Select>
        </div>
        <DataTable columns={columns} rows={rows} rowKey={(i) => i.incidentId} onRowClick={(i) => setOpenId(i.incidentId)} empty={<EmptyState title="No incidents in this view" />} />
      </Panel>
      <Sheet open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="w-full sm:max-w-lg">
          {open && <IncidentDetail key={`${open.incidentId}-${open.version}`} incident={open} facility={facilities.find((f) => f.facilityId === open.facilityId)} staff={staff} />}
        </SheetContent>
      </Sheet>
      {creating && <IncidentCreateDialog facilities={facilities} onClose={() => setCreating(false)} />}
    </>
  );
}

const STEP_LABEL: Record<IncidentStatus, string> = { OPEN: "Reopen", ACKNOWLEDGED: "Acknowledge", ASSIGNED: "Mark assigned", IN_PROGRESS: "Start work", RESOLVED: "Mark resolved", VERIFIED: "Verify resolution", CLOSED: "Close incident" };

function IncidentDetail({ incident: i, facility, staff }: { incident: Incident; facility: Facility | undefined; staff: User[] }) {
  const me = useMe();
  const manager = can(me, "incident.manage");
  const worker = can(me, "incident.work") && (i.assigneeId === me.userId || me.role === "FACILITY_MANAGER");
  const [assignee, setAssignee] = useState(i.assigneeId ?? "");
  const [notes, setNotes] = useState(i.resolutionNotes);
  const update = useAction((patch: Parameters<typeof api.updateIncident>[1]) => api.updateIncident(i.incidentId, { ...patch, idempotencyKey: newIdempotencyKey() }), {
    success: (r) => `${r.incidentId} updated: ${humanize(r.status).toLowerCase()}.`, silentError: true,
  });
  const who = (id: string | null) => staff.find((s) => s.userId === id)?.name ?? id ?? "—";
  const idx = INCIDENT_FLOW.indexOf(i.status);
  const next = INCIDENT_TRANSITIONS[i.status].filter((s) => (s === "VERIFIED" || s === "CLOSED" ? manager : s === "ACKNOWLEDGED" ? manager || can(me, "incident.work") : s === "ASSIGNED" ? manager : manager || worker));
  const candidates = staff.filter((s) => (s.role === "MAINTENANCE_STAFF" || s.role === "FACILITY_MANAGER") && s.organizationId === i.organizationId);
  const step = (s: IncidentStatus) => update.mutate({ status: s, ...(s === "RESOLVED" ? { resolutionNotes: notes } : {}), ...(s === "ASSIGNED" && assignee ? { assigneeId: assignee } : {}) });

  return (
    <>
      <SheetHeader><SheetTitle>{INCIDENT_CATEGORY_LABEL[i.category]}</SheetTitle><SheetDescription><span className="font-mono">{i.incidentId}</span> · {facility?.name}</SheetDescription></SheetHeader>
      <div className="mt-4 flex flex-wrap items-center gap-2"><StatusBadge value={i.severity} /><StatusBadge value={i.status} />{i.escalated && <StatusBadge value="x" tone="danger" label="Escalated" />}</div>
      <ol className="mt-4 flex flex-wrap gap-1" aria-label="Incident workflow">
        {INCIDENT_FLOW.map((s, n) => <li key={s} className={cn("rounded-full border px-2 py-0.5 text-[0.65rem]", n < idx ? "border-ok/40 bg-ok/10 text-ok" : n === idx ? "border-primary bg-primary/15 font-medium" : "border-border text-muted-foreground")}>{humanize(s)}</li>)}
      </ol>
      <p className="mt-4 text-sm">{i.description}</p>
      <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-muted-foreground">Reported by</dt><dd>{who(i.reporterId)}</dd>
        <dt className="text-muted-foreground">Assigned to</dt><dd>{who(i.assigneeId)}</dd>
        <dt className="text-muted-foreground">Created</dt><dd><Mono className="text-foreground">{fmtDateTime(i.createdAt)}</Mono></dd>
        <dt className="text-muted-foreground">Due</dt><dd><Mono className="text-foreground">{fmtDateTime(i.dueAt)}</Mono> <span className="text-xs text-muted-foreground">({timeAgo(i.dueAt)})</span></dd>
        {i.resolvedAt && <><dt className="text-muted-foreground">Resolved</dt><dd><Mono className="text-foreground">{fmtDateTime(i.resolvedAt)}</Mono></dd></>}
        {i.resolutionNotes && <><dt className="text-muted-foreground">Resolution</dt><dd>{i.resolutionNotes}</dd></>}
      </dl>

      {i.status !== "CLOSED" && (manager || worker || next.length > 0) && (
        <div className="mt-6 space-y-4 border-t border-border pt-5">
          {manager && (
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
              <Field label="Responsible person"><Select value={assignee} onChange={(e) => setAssignee(e.target.value)}><option value="">Choose…</option>{candidates.map((s) => <option key={s.userId} value={s.userId}>{s.name} — {ROLE_LABEL[s.role]}</option>)}</Select></Field>
              <Button variant="outline" disabled={!assignee || assignee === i.assigneeId || update.isPending} onClick={() => update.mutate({ assigneeId: assignee })}>{i.assigneeId ? "Reassign" : "Assign"}</Button>
            </div>
          )}
          {(i.status === "IN_PROGRESS" || i.status === "ASSIGNED") && (manager || worker) && (
            <Field label="Resolution notes" hint="Required before the incident can be marked resolved"><TextArea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} /></Field>
          )}
          {update.error && <ErrorPanel error={update.error} onRetry={() => update.reset()} />}
          <div className="flex flex-wrap gap-2">
            {next.map((s) => <Button key={s} size="sm" variant={s === "IN_PROGRESS" && i.status === "RESOLVED" ? "ghost" : "default"} disabled={update.isPending} onClick={() => step(s)}>{update.isPending && <Spinner />} {s === "IN_PROGRESS" && i.status === "RESOLVED" ? "Reopen — not fixed" : STEP_LABEL[s]}</Button>)}
            {!i.escalated && isIncidentOpen(i.status) && <Button size="sm" variant="outline" disabled={update.isPending} onClick={() => update.mutate({ escalate: true })}><ArrowUpCircle /> Escalate</Button>}
          </div>
          {i.status === "RESOLVED" && !manager && <p className="text-xs text-muted-foreground">Waiting for a manager or coordinator to verify the fix.</p>}
        </div>
      )}
    </>
  );
}
