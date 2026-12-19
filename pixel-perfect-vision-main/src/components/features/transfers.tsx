import { useState } from "react";
import { ErrorPanel, Field, Mono, Select, Spinner, StatusBadge, TextArea, TextInput, useAction } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { can } from "@/domain/permissions";
import { TRANSFER_FLOW, TRANSFER_TRANSITIONS } from "@/domain/workflows";
import type { Facility, Transfer, TransferStatus, User } from "@/domain/types";
import { useMe } from "@/hooks/use-me";
import { fmtDateTime, humanize, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { api, newIdempotencyKey } from "@/services/api";

export function TransferStepper({ status }: { status: TransferStatus }) {
  const terminal = status === "FAILED" || status === "CANCELLED";
  const idx = status === "PARTIALLY_RECEIVED" ? TRANSFER_FLOW.length - 1 : TRANSFER_FLOW.indexOf(status);
  return (
    <ol className="flex flex-wrap gap-x-1 gap-y-1.5" aria-label="Transfer progress">
      {TRANSFER_FLOW.map((s, i) => (
        <li key={s} className={cn("rounded-full border px-2 py-0.5 text-[0.65rem]", terminal ? "border-border text-muted-foreground" : i < idx ? "border-ok/40 bg-ok/10 text-ok" : i === idx ? "border-primary bg-primary/15 font-medium text-foreground" : "border-border text-muted-foreground")}>
          {i === TRANSFER_FLOW.length - 1 && status === "PARTIALLY_RECEIVED" ? "Partially received" : humanize(s)}
        </li>
      ))}
      {terminal && <li><StatusBadge value={status} /></li>}
    </ol>
  );
}

const NEXT_LABEL: Partial<Record<TransferStatus, string>> = {
  SUBMITTED: "Submit for approval", APPROVED: "Approve", RESERVED: "Reserve stock", PICKED_UP: "Confirm pickup", IN_TRANSIT: "Mark in transit", CANCELLED: "Cancel transfer", FAILED: "Mark as failed",
};

/** Every action is offered only if the role may take it; the API checks again. */
export function TransferPanel({ transfer: t, facilities, staff }: { transfer: Transfer; facilities: Facility[]; staff: User[] }) {
  const me = useMe();
  const fname = (id: string) => facilities.find((f) => f.facilityId === id)?.name ?? id;
  const who = (id: string | null) => (id ? (staff.find((s) => s.userId === id)?.name ?? id) : "—");
  const volunteer = me.role === "FIELD_VOLUNTEER";
  const [received, setReceived] = useState<Record<string, string>>(() => Object.fromEntries(t.items.map((i) => [i.lotId, String(i.quantity)])));
  const [note, setNote] = useState("");
  const [assignee, setAssignee] = useState(t.assignedVolunteerId ?? "");

  const move = useAction((status: TransferStatus) => api.updateTransferStatus(t.transferId, { status, idempotencyKey: newIdempotencyKey() }), { success: (r) => `${r.transferId} is now ${humanize(r.status).toLowerCase()}.`, silentError: true });
  const accept = useAction(() => api.acceptTransferTask(t.transferId), { success: () => "Task accepted.", silentError: true });
  const assign = useAction(() => api.assignVolunteer(t.transferId, assignee), { success: () => "Volunteer assigned.", silentError: true });
  const receive = useAction(() => api.receiveTransfer(t.transferId, { received: Object.fromEntries(Object.entries(received).map(([k, v]) => [k, Number(v)])), note, idempotencyKey: newIdempotencyKey() }), {
    success: (r) => (r.status === "RECEIVED" ? `${r.transferId} received in full.` : `${r.transferId} recorded as partially received.`), silentError: true,
  });

  const allowed = (to: TransferStatus) => {
    if (to === "RECEIVED" || to === "PARTIALLY_RECEIVED") return false;
    if (volunteer) return t.volunteerAccepted && (to === "PICKED_UP" || to === "IN_TRANSIT" || to === "FAILED");
    if (to === "SUBMITTED") return can(me, "transfer.create");
    if (to === "APPROVED") return can(me, "transfer.approve");
    return can(me, "transfer.dispatch");
  };
  const next = TRANSFER_TRANSITIONS[t.status].filter(allowed);
  const canReceive = t.status === "IN_TRANSIT" && can(me, "transfer.receive") && (me.role === "NETWORK_COORDINATOR" || me.facilityIds.includes(t.destinationFacilityId));
  const error = move.error ?? accept.error ?? assign.error ?? receive.error;
  const busy = move.isPending || accept.isPending || assign.isPending || receive.isPending;
  const closed = TRANSFER_TRANSITIONS[t.status].length === 0;

  return (
    <div className="space-y-5 text-sm">
      <TransferStepper status={t.status} />
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-lg bg-muted p-3">
        <div className="min-w-0"><p className="eyebrow">Pickup</p><p className="truncate font-medium">{fname(t.sourceFacilityId)}</p><p className="truncate text-xs text-muted-foreground">{facilities.find((f) => f.facilityId === t.sourceFacilityId)?.address}</p></div>
        <span aria-hidden className="text-muted-foreground">→</span>
        <div className="min-w-0"><p className="eyebrow">Destination</p><p className="truncate font-medium">{fname(t.destinationFacilityId)}</p><p className="truncate text-xs text-muted-foreground">{facilities.find((f) => f.facilityId === t.destinationFacilityId)?.address}</p></div>
      </div>
      <div>
        <p className="eyebrow mb-1.5">Resources</p>
        <ul className="divide-y divide-border/60 rounded-lg border border-border">
          {t.items.map((i) => (
            <li key={i.lotId + (i.requirementId ?? "")} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0"><span className="block truncate">{i.quantity} {i.unit} · {i.resourceName}</span><Mono>{i.lotId}{i.requirementId ? ` → ${i.requirementId}` : ""}</Mono></span>
              {i.receivedQuantity !== null ? <StatusBadge value={i.receivedQuantity === i.quantity ? "RECEIVED" : "PARTIALLY_RECEIVED"} label={`${i.receivedQuantity} received`} />
                : canReceive ? <TextInput type="number" min={0} max={i.quantity} value={received[i.lotId] ?? ""} onChange={(e) => setReceived((p) => ({ ...p, [i.lotId]: e.target.value }))} className="w-20" aria-label={`Received quantity of ${i.resourceName}`} /> : null}
            </li>
          ))}
        </ul>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
        <dt className="text-muted-foreground">Collect by</dt><dd><Mono className="text-foreground">{fmtDateTime(t.collectionDeadline)}</Mono> <span className="text-xs text-muted-foreground">({timeAgo(t.collectionDeadline)})</span></dd>
        <dt className="text-muted-foreground">Instructions</dt><dd>{t.instructions || "—"}</dd>
        <dt className="text-muted-foreground">Initiated by</dt><dd>{who(t.initiatedBy)}</dd>
        <dt className="text-muted-foreground">Approved by</dt><dd>{who(t.approvedBy)}</dd>
        <dt className="text-muted-foreground">Carrier</dt><dd>{who(t.assignedVolunteerId)}{t.assignedVolunteerId && (t.volunteerAccepted ? " · accepted" : " · not yet accepted")}</dd>
        <dt className="text-muted-foreground">Dispatched by</dt><dd>{who(t.dispatchedBy)}</dd>
        <dt className="text-muted-foreground">Received by</dt><dd>{who(t.receivedBy)}</dd>
        {t.discrepancyNote && <><dt className="text-muted-foreground">Discrepancy</dt><dd className="text-warn">{t.discrepancyNote}</dd></>}
      </dl>

      {error && <ErrorPanel error={error} onRetry={() => { move.reset(); accept.reset(); assign.reset(); receive.reset(); }} />}

      {!closed && !volunteer && can(me, "transfer.dispatch") && (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <Field label="Assign a field volunteer"><Select value={assignee} onChange={(e) => setAssignee(e.target.value)}><option value="">Choose…</option>{staff.filter((s) => s.role === "FIELD_VOLUNTEER").map((s) => <option key={s.userId} value={s.userId}>{s.name}</option>)}</Select></Field>
          <Button variant="outline" disabled={!assignee || assignee === t.assignedVolunteerId || busy} onClick={() => assign.mutate(undefined)}>Assign</Button>
        </div>
      )}
      {volunteer && !t.volunteerAccepted && !closed && <Button className="w-full" disabled={busy} onClick={() => accept.mutate(undefined)}>{accept.isPending && <Spinner />} Accept this task</Button>}
      {canReceive && (
        <div className="space-y-3 rounded-lg border border-primary/40 bg-primary/5 p-3">
          <p className="font-medium">Confirm receipt at {fname(t.destinationFacilityId)}</p>
          <p className="text-xs text-muted-foreground">Count what arrived and enter it above. A transfer is only marked received by the receiving facility.</p>
          <Field label="Discrepancy note" hint="Required if anything is missing"><TextArea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className="min-h-14" /></Field>
          <Button disabled={busy} onClick={() => receive.mutate(undefined)}>{receive.isPending && <Spinner />} Confirm receipt</Button>
        </div>
      )}
      {next.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {next.map((s) => <Button key={s} size="sm" variant={s === "CANCELLED" || s === "FAILED" ? "ghost" : "default"} disabled={busy} onClick={() => move.mutate(s)}>{move.isPending && move.variables === s && <Spinner />} {NEXT_LABEL[s] ?? humanize(s)}</Button>)}
        </div>
      )}
      {t.status === "IN_TRANSIT" && !canReceive && <p className="text-xs text-muted-foreground">Waiting for the receiving facility to count and confirm receipt.</p>}
    </div>
  );
}
