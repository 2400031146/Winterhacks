import { useState } from "react";
import { DataTable, ErrorPanel, Field, Mono, Panel, Select, Spinner, StatusBadge, TextInput, useAction, type Column } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { availableBeds } from "@/domain/capacity";
import { FACILITY_STATUSES, type Facility, type FacilityStatus, type OccupancyEvent, type OccupancyEventType, type Reservation } from "@/domain/types";
import { useCan } from "@/hooks/use-me";
import { fmtDateTime, humanize, timeAgo } from "@/lib/format";
import { api, newIdempotencyKey } from "@/services/api";
import { ConfirmDialog } from "./dialogs";

const EVENT_OPTIONS: { value: OccupancyEventType; label: string }[] = [
  { value: "ADMISSION", label: "Admission" },
  { value: "DEPARTURE", label: "Departure" },
  { value: "BEDS_OUT_OF_SERVICE", label: "Take beds out of service" },
  { value: "BEDS_RESTORED", label: "Return beds to service" },
  { value: "ADJUST_TOTAL", label: "Set total beds" },
];

export function CapacityBreakdown({ facility }: { facility: Facility }) {
  const c = facility.capacity;
  const cells: [string, number, string][] = [["Total", c.total, ""], ["Occupied", c.occupied, "−"], ["Reserved", c.reserved, "−"], ["Out of service", c.outOfService, "−"], ["Available", availableBeds(c), "="]];
  return (
    <div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {cells.map(([label, value, op], i) => (
          <div key={label} className={`relative rounded-lg border p-3 ${i === 4 ? "border-ok/40 bg-ok/10" : "border-border bg-muted"}`}>
            {op && <span className="absolute -left-2.5 top-1/2 hidden -translate-y-1/2 text-muted-foreground sm:block" aria-hidden>{op}</span>}
            <p className="eyebrow">{label}</p>
            <p className="mt-1 text-2xl font-semibold tnum">{value}</p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground"><Mono>AVAILABLE = TOTAL − OCCUPIED − RESERVED − OUT_OF_SERVICE</Mono> · last updated {fmtDateTime(facility.lastReportedAt)} ({timeAgo(facility.lastReportedAt)})</p>
    </div>
  );
}

export function OccupancyForm({ facility }: { facility: Facility }) {
  const allowed = useCan("capacity.update");
  const [type, setType] = useState<OccupancyEventType>("ADMISSION");
  const [count, setCount] = useState("1");
  const [caseRef, setCaseRef] = useState("");
  const post = useAction(() => api.postOccupancyEvent(facility.facilityId, { type, count: Number(count), caseRef: caseRef.trim() || null, idempotencyKey: newIdempotencyKey() }), {
    success: (f) => `Recorded. ${availableBeds(f.capacity)} places now available at ${f.name}.`, silentError: true, onDone: () => { setCount("1"); setCaseRef(""); },
  });
  if (!allowed) return <p className="text-sm text-muted-foreground">Your role can view capacity but not change it.</p>;
  return (
    <form className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,0.7fr)_minmax(0,1fr)_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); post.mutate(undefined); }}>
      <Field label="Change"><Select value={type} onChange={(e) => setType(e.target.value as OccupancyEventType)}>{EVENT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
      <Field label={type === "ADJUST_TOTAL" ? "New total" : "Count"}><TextInput type="number" min={type === "ADJUST_TOTAL" ? 0 : 1} value={count} onChange={(e) => setCount(e.target.value)} required /></Field>
      <Field label="Anonymous reference" hint="Optional, e.g. CASE-4K2P. Never a name."><TextInput value={caseRef} onChange={(e) => setCaseRef(e.target.value.toUpperCase())} pattern="[A-Z0-9\-]{4,20}" placeholder="CASE-…" /></Field>
      <Button type="submit" disabled={post.isPending} className="sm:mb-[1.35rem]">{post.isPending && <Spinner />} Record</Button>
      {post.error && <ErrorPanel error={post.error} className="sm:col-span-4" onRetry={() => post.reset()} />}
    </form>
  );
}

export function StatusControl({ facility }: { facility: Facility }) {
  const allowed = useCan("facility.update");
  const [status, setStatus] = useState<FacilityStatus>(facility.operationalStatus);
  const [accepting, setAccepting] = useState(facility.acceptingPlacements);
  const [confirm, setConfirm] = useState(false);
  const save = useAction(() => api.updateFacilityStatus(facility.facilityId, { status, acceptingPlacements: accepting, version: facility.version }), {
    success: (f) => `${f.name} is now ${humanize(f.operationalStatus).toLowerCase()}.`, silentError: true, onDone: () => setConfirm(false),
  });
  const dirty = status !== facility.operationalStatus || accepting !== facility.acceptingPlacements;
  if (!allowed) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
      <Field label="Operational status"><Select value={status} onChange={(e) => setStatus(e.target.value as FacilityStatus)}>{FACILITY_STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}</Select></Field>
      <Field label="Placement intake"><Select value={accepting ? "yes" : "no"} onChange={(e) => setAccepting(e.target.value === "yes")} disabled={status !== "OPERATIONAL"}><option value="yes">Accepting placements</option><option value="no">Not accepting placements</option></Select></Field>
      <Button variant="outline" disabled={!dirty} onClick={() => setConfirm(true)}>Update status</Button>
      {save.error && <ErrorPanel error={save.error} className="sm:col-span-3" onRetry={() => { save.reset(); setStatus(facility.operationalStatus); }} />}
      <ConfirmDialog open={confirm} pending={save.isPending} title={`Set ${facility.name} to ${humanize(status).toLowerCase()}?`}
        description="The change is recorded in the audit trail and is visible to the whole network once the server confirms it." confirmLabel="Confirm change"
        onCancel={() => setConfirm(false)} onConfirm={() => save.mutate(undefined)} />
    </div>
  );
}

export function ReservationList({ reservations, facilityName }: { reservations: Reservation[]; facilityName: (id: string) => string }) {
  const allowed = useCan("capacity.reserve");
  const resolve = useAction(({ id, action }: { id: string; action: "CANCEL" | "CONVERT" }) => api.resolveReservation(id, action), {
    success: (r) => (r.status === "CONSUMED" ? `${r.quantity} places admitted for ${r.caseRef}.` : `Reservation ${r.reservationId} cancelled.`),
  });
  const columns: Column<Reservation>[] = [
    { key: "id", header: "Reservation", cell: (r) => <><Mono className="text-foreground">{r.reservationId}</Mono><span className="block text-xs text-muted-foreground">{facilityName(r.facilityId)}</span></> },
    { key: "ref", header: "Reference", cell: (r) => <Mono>{r.caseRef}</Mono> },
    { key: "qty", header: "Places", cell: (r) => <span className="tnum">{r.quantity}</span> },
    { key: "exp", header: "Holds until", hideBelow: "md", cell: (r) => <Mono>{fmtDateTime(r.expiresAt)}</Mono> },
    { key: "st", header: "Status", cell: (r) => <StatusBadge value={r.status} /> },
    { key: "act", header: "", className: "text-right", cell: (r) => r.status === "ACTIVE" && allowed ? (
      <span className="inline-flex gap-1.5">
        <Button size="sm" variant="outline" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: r.reservationId, action: "CONVERT" })}>Admit</Button>
        <Button size="sm" variant="ghost" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: r.reservationId, action: "CANCEL" })}>Release</Button>
      </span>) : null },
  ];
  return <DataTable columns={columns} rows={reservations} rowKey={(r) => r.reservationId} />;
}

export function OccupancyHistory({ events }: { events: OccupancyEvent[] }) {
  const columns: Column<OccupancyEvent>[] = [
    { key: "at", header: "Time (UTC)", cell: (e) => <Mono>{fmtDateTime(e.at)}</Mono> },
    { key: "type", header: "Change", cell: (e) => humanize(e.type) },
    { key: "n", header: "Count", cell: (e) => <span className="tnum">{e.count}</span> },
    { key: "ref", header: "Reference", hideBelow: "md", cell: (e) => <Mono>{e.caseRef ?? "—"}</Mono> },
    { key: "after", header: "Available after", cell: (e) => <span className="tnum">{availableBeds(e.capacityAfter)}</span> },
    { key: "by", header: "Recorded by", hideBelow: "lg", cell: (e) => <Mono>{e.actorId}</Mono> },
  ];
  return <Panel flush title="Capacity history" description="Every change is recorded; availability is never edited directly."><DataTable columns={columns} rows={events.slice(0, 40)} rowKey={(e) => e.eventId} /></Panel>;
}
