import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, Plus } from "lucide-react";
import { useState } from "react";
import { EmptyState, ErrorPanel, Field, Mono, PageHeader, Panel, Select, Spinner, StatusBadge, TextArea, TextInput, useAction } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { availableBeds } from "@/domain/capacity";
import { isIncidentOpen, isTransferActive } from "@/domain/workflows";
import type { Handoff } from "@/domain/types";
import { useCan, useMe } from "@/hooks/use-me";
import { fmtDateTime, timeAgo } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { api } from "@/services/api";
import { q } from "@/services/api/queries";

export const Route = createFileRoute("/_authenticated/handoffs")({
  head: () => pageHead("Shift handoffs", "What the outgoing shift recorded and whether the incoming shift has acknowledged it."),
  loader: ({ context: { queryClient: c } }) => Promise.all([c.ensureQueryData(q.handoffs()), c.ensureQueryData(q.facilities()), c.ensureQueryData(q.incidents()), c.ensureQueryData(q.transfers())]),
  component: Handoffs,
});

function Handoffs() {
  const me = useMe();
  const { data: handoffs } = useSuspenseQuery(q.handoffs());
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const canViewStaff = useCan("staff.view");
  const staff = useQuery({ ...q.staff(), enabled: canViewStaff }).data ?? [];
  const canWrite = useCan("handoff.write");
  const [creating, setCreating] = useState(false);
  const fname = (id: string) => facilities.find((f) => f.facilityId === id)?.name ?? id;
  const who = (id: string | null) => staff.find((s) => s.userId === id)?.name ?? id ?? "—";
  const ack = useAction((id: string) => api.acknowledgeHandoff(id), { success: (h) => `Handoff ${h.handoffId} acknowledged.` });
  const pending = handoffs.filter((h) => h.status === "PENDING_REVIEW");

  const card = (h: Handoff) => (
    <li key={h.handoffId}>
      <Panel flush variant={h.status === "PENDING_REVIEW" ? "glass" : "solid"}>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 px-4 py-3">
          <div className="min-w-0"><p className="truncate text-sm font-semibold">{fname(h.facilityId)} · {h.shiftLabel}</p><p className="text-xs text-muted-foreground"><Mono>{h.handoffId}</Mono> · written by {who(h.createdBy)} · <Mono>{fmtDateTime(h.createdAt)}</Mono> ({timeAgo(h.createdAt)})</p></div>
          <StatusBadge value={h.status} label={h.status === "PENDING_REVIEW" ? "Awaiting acknowledgment" : "Acknowledged"} />
        </div>
        <div className="grid gap-x-8 gap-y-4 p-4 text-sm md:grid-cols-2">
          <div><p className="eyebrow mb-1">Facility condition</p><p>{h.facilityCondition}</p></div>
          <div><p className="eyebrow mb-1">Capacity changes</p><p>{h.capacityNotes || "None recorded"}</p></div>
          <div><p className="eyebrow mb-1">Unresolved incidents</p><p>{h.unresolvedIncidentIds.length ? h.unresolvedIncidentIds.map((x) => <Mono key={x} className="mr-2 text-foreground">{x}</Mono>) : "None"}</p></div>
          <div><p className="eyebrow mb-1">Pending transfers</p><p>{h.pendingTransferIds.length ? h.pendingTransferIds.map((x) => <Mono key={x} className="mr-2 text-foreground">{x}</Mono>) : "None"}</p></div>
          <div><p className="eyebrow mb-1">Outstanding tasks</p>{h.outstandingTasks.length ? <ul className="list-inside list-disc space-y-0.5">{h.outstandingTasks.map((t) => <li key={t}>{t}</li>)}</ul> : <p>None</p>}</div>
          <div><p className="eyebrow mb-1">Special instructions</p><p>{h.instructions || "None"}</p></div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-4 py-3 text-xs text-muted-foreground">
          {h.status === "ACKNOWLEDGED" ? <span className="inline-flex items-center gap-1.5 text-ok"><CheckCircle2 className="size-3.5" /> Reviewed and acknowledged by {who(h.reviewedBy)} · <Mono>{fmtDateTime(h.acknowledgedAt)}</Mono></span>
            : h.createdBy === me.userId && me.role !== "NETWORK_COORDINATOR" ? <span>Incoming staff must acknowledge this handoff — you wrote it, so you cannot.</span>
            : canWrite ? <><span>Read every section before acknowledging.</span><Button size="sm" disabled={ack.isPending} onClick={() => ack.mutate(h.handoffId)}>{ack.isPending && <Spinner />} I have read this — acknowledge</Button></>
            : <span>Awaiting acknowledgment by incoming staff.</span>}
        </div>
      </Panel>
    </li>
  );

  return (
    <>
      <PageHeader eyebrow="Operations" title="Shift handoffs" description="So that nothing is lost between shifts: the outgoing shift records the state of the facility, the incoming shift acknowledges it."
        actions={canWrite && <Button size="sm" onClick={() => setCreating(true)}><Plus /> Record handoff</Button>} />
      {handoffs.length === 0 && <Panel><EmptyState title="No handoffs recorded" description="Record one at the end of a shift." /></Panel>}
      {pending.length > 0 && <><p className="eyebrow mb-2">Awaiting acknowledgment · {pending.length}</p><ul className="mb-6 space-y-4">{pending.map(card)}</ul></>}
      {handoffs.some((h) => h.status === "ACKNOWLEDGED") && <><p className="eyebrow mb-2">Acknowledged</p><ul className="space-y-4">{handoffs.filter((h) => h.status === "ACKNOWLEDGED").map(card)}</ul></>}
      {creating && <CreateHandoff onClose={() => setCreating(false)} />}
    </>
  );
}

function CreateHandoff({ onClose }: { onClose: () => void }) {
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const { data: incidents } = useSuspenseQuery(q.incidents());
  const { data: transfers } = useSuspenseQuery(q.transfers());
  const [facilityId, setFacilityId] = useState(facilities[0]?.facilityId ?? "");
  const [shiftLabel, setShiftLabel] = useState("Day → Night");
  const [condition, setCondition] = useState("");
  const [capacityNotes, setCapacityNotes] = useState("");
  const [tasks, setTasks] = useState("");
  const [instructions, setInstructions] = useState("");
  const [problem, setProblem] = useState("");
  const f = facilities.find((x) => x.facilityId === facilityId);
  const openInc = incidents.filter((i) => i.facilityId === facilityId && isIncidentOpen(i.status));
  const openTrf = transfers.filter((t) => (t.sourceFacilityId === facilityId || t.destinationFacilityId === facilityId) && isTransferActive(t.status));
  const create = useAction(() => api.createHandoff({
    facilityId, shiftLabel, facilityCondition: condition, capacityNotes, instructions, outstandingTasks: tasks.split("\n"),
    unresolvedIncidentIds: openInc.map((i) => i.incidentId), pendingTransferIds: openTrf.map((t) => t.transferId),
  }), { success: (h) => `Handoff ${h.handoffId} recorded; awaiting acknowledgment.`, silentError: true, onDone: onClose });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Record a shift handoff</DialogTitle><DialogDescription>Open incidents and pending transfers for the facility are attached automatically from current records.</DialogDescription></DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" noValidate onSubmit={(e) => { e.preventDefault(); if (condition.trim().length < 10) return setProblem("Describe the current facility condition in at least 10 characters."); setProblem(""); create.mutate(undefined); }}>
          <Field label="Facility" required><Select value={facilityId} onChange={(e) => setFacilityId(e.target.value)}>{facilities.map((x) => <option key={x.facilityId} value={x.facilityId}>{x.name}</option>)}</Select></Field>
          <Field label="Shift change" required><Select value={shiftLabel} onChange={(e) => setShiftLabel(e.target.value)}>{["Day → Night", "Night → Day", "Morning → Afternoon", "Afternoon → Night"].map((s) => <option key={s}>{s}</option>)}</Select></Field>
          <div className="rounded-lg bg-muted p-3 text-xs text-muted-foreground sm:col-span-2">
            Attached from records: {f ? `${availableBeds(f.capacity)} places available, ${f.capacity.occupied} occupied` : ""} · {openInc.length} unresolved incident{openInc.length === 1 ? "" : "s"} {openInc.map((i) => i.incidentId).join(", ")} · {openTrf.length} pending transfer{openTrf.length === 1 ? "" : "s"} {openTrf.map((t) => t.transferId).join(", ")}
          </div>
          <Field label="Current facility condition" required error={problem || undefined} className="sm:col-span-2"><TextArea value={condition} onChange={(e) => setCondition(e.target.value)} maxLength={600} /></Field>
          <Field label="Capacity changes this shift"><TextInput value={capacityNotes} onChange={(e) => setCapacityNotes(e.target.value)} maxLength={200} /></Field>
          <Field label="Special instructions"><TextInput value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={300} /></Field>
          <Field label="Unfinished assignments" hint="One per line" className="sm:col-span-2"><TextArea value={tasks} onChange={(e) => setTasks(e.target.value)} maxLength={600} /></Field>
          {create.error && <ErrorPanel error={create.error} className="sm:col-span-2" />}
          <DialogFooter className="sm:col-span-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending && <Spinner />} Record handoff</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
