import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ErrorPanel, Field, Select, Spinner, TextArea, TextInput, useAction } from "@/components/common/ui";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { INCIDENT_CATEGORY_LABEL, PRIORITIES, UTILITY_LABEL, UTILITY_TYPES, type Facility, type Incident, type IncidentCategory, type Priority, type UtilityStatus, type UtilityType } from "@/domain/types";
import { fromLocalInput, humanize, toLocalInput } from "@/lib/format";
import { api } from "@/services/api";

export function ConfirmDialog({ open, title, description, confirmLabel, onConfirm, onCancel, pending }: {
  open: boolean; title: string; description: string; confirmLabel: string; onConfirm: () => void; onCancel: () => void; pending?: boolean;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{description}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={pending} onClick={(e) => { e.preventDefault(); onConfirm(); }}>{pending && <Spinner />} {confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function UtilityReportDialog({ facilities, incidents, initial, onClose }: {
  facilities: Facility[]; incidents: Incident[]; initial: { facilityId: string; utilityType: UtilityType }; onClose: () => void;
}) {
  const [facilityId, setFacilityId] = useState(initial.facilityId);
  const [utilityType, setUtilityType] = useState<UtilityType>(initial.utilityType);
  const [status, setStatus] = useState<Exclude<UtilityStatus, "UNKNOWN">>("OPERATIONAL");
  const [notes, setNotes] = useState("");
  const [incidentId, setIncidentId] = useState("");
  const report = useAction(() => api.reportUtility(facilityId, { utilityType, status, notes, incidentId: incidentId || null }), {
    success: () => `${UTILITY_LABEL[utilityType]} recorded as ${humanize(status).toLowerCase()}.`, silentError: true, onDone: onClose,
  });
  const related = incidents.filter((i) => i.facilityId === facilityId && i.status !== "CLOSED");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Report utility status</DialogTitle><DialogDescription>Record what you verified in person. This is a manual report, not a sensor reading.</DialogDescription></DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); report.mutate(undefined); }}>
          <Field label="Facility" required><Select value={facilityId} onChange={(e) => { setFacilityId(e.target.value); setIncidentId(""); }}>{facilities.map((f) => <option key={f.facilityId} value={f.facilityId}>{f.name}</option>)}</Select></Field>
          <Field label="Utility" required><Select value={utilityType} onChange={(e) => setUtilityType(e.target.value as UtilityType)}>{UTILITY_TYPES.map((u) => <option key={u} value={u}>{UTILITY_LABEL[u]}</option>)}</Select></Field>
          <Field label="Status" required><Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>{(["OPERATIONAL", "LIMITED", "UNAVAILABLE", "UNDER_INSPECTION"] as const).map((s) => <option key={s} value={s}>{humanize(s)}</option>)}</Select></Field>
          <Field label="Related incident"><Select value={incidentId} onChange={(e) => setIncidentId(e.target.value)}><option value="">None</option>{related.map((i) => <option key={i.incidentId} value={i.incidentId}>{i.incidentId} — {INCIDENT_CATEGORY_LABEL[i.category]}</option>)}</Select></Field>
          <Field label="Supporting notes" className="sm:col-span-2"><TextArea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={400} /></Field>
          {report.error && <ErrorPanel error={report.error} className="sm:col-span-2" />}
          <DialogFooter className="sm:col-span-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={report.isPending}>{report.isPending && <Spinner />} Save report</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const incidentSchema = z.object({
  facilityId: z.string().min(1, "Choose a facility"),
  category: z.string().min(1),
  severity: z.string().min(1),
  description: z.string().trim().min(10, "Describe the problem in at least 10 characters").max(600),
  dueAt: z.string().min(1, "Set when this must be dealt with").refine((v) => new Date(v).getTime() > Date.now(), "Due time must be in the future"),
});
export function IncidentCreateDialog({ facilities, defaultFacilityId, onClose }: { facilities: Facility[]; defaultFacilityId?: string; onClose: () => void }) {
  const form = useForm({
    resolver: zodResolver(incidentSchema),
    defaultValues: { facilityId: defaultFacilityId ?? facilities[0]?.facilityId ?? "", category: "WATER_OUTAGE", severity: "MEDIUM", description: "", dueAt: toLocalInput(new Date(Date.now() + 24 * 3_600_000).toISOString()) },
  });
  const create = useAction((v: z.output<typeof incidentSchema>) => api.createIncident({ facilityId: v.facilityId, category: v.category as IncidentCategory, severity: v.severity as Priority, description: v.description, dueAt: fromLocalInput(v.dueAt) }), {
    success: (i) => `${i.incidentId} opened.`, silentError: true, onDone: onClose,
  });
  const err = form.formState.errors;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Report an incident</DialogTitle><DialogDescription>Describe the operational problem. Do not include names or personal details of residents.</DialogDescription></DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={form.handleSubmit((v) => create.mutate(v))} noValidate>
          <Field label="Facility" required error={err.facilityId?.message} className="sm:col-span-2"><Select {...form.register("facilityId")}>{facilities.map((f) => <option key={f.facilityId} value={f.facilityId}>{f.name}</option>)}</Select></Field>
          <Field label="Category" required><Select {...form.register("category")}>{Object.entries(INCIDENT_CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Severity" required><Select {...form.register("severity")}>{PRIORITIES.map((p) => <option key={p} value={p}>{humanize(p)}</option>)}</Select></Field>
          <Field label="Description" required error={err.description?.message} className="sm:col-span-2"><TextArea {...form.register("description")} /></Field>
          <Field label="Due by" required error={err.dueAt?.message} hint="Your local time" className="sm:col-span-2"><TextInput type="datetime-local" {...form.register("dueAt")} /></Field>
          {create.error && <ErrorPanel error={create.error} className="sm:col-span-2" />}
          <DialogFooter className="sm:col-span-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending && <Spinner />} Open incident</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
