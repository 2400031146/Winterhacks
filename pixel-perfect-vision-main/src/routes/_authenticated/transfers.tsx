import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { DataTable, EmptyState, ErrorPanel, Field, Mono, PageHeader, Panel, Select, Spinner, StatusBadge, TextArea, TextInput, useAction, type Column } from "@/components/common/ui";
import { TransferPanel } from "@/components/features/transfers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { isTransferActive } from "@/domain/workflows";
import type { Transfer } from "@/domain/types";
import { useCan } from "@/hooks/use-me";
import { fmtDateTime, fromLocalInput, timeAgo, toLocalInput } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { api } from "@/services/api";
import { q } from "@/services/api/queries";

export const Route = createFileRoute("/_authenticated/transfers")({
  validateSearch: (s: Record<string, unknown>): { show?: string } => (typeof s["show"] === "string" ? { show: s["show"] } : {}),
  head: () => pageHead("Transfers", "Inter-facility transfers from draft to confirmed receipt."),
  loader: ({ context: { queryClient: c } }) => Promise.all([c.ensureQueryData(q.transfers()), c.ensureQueryData(q.facilities()), c.ensureQueryData(q.lots()), c.ensureQueryData(q.requirements())]),
  component: Transfers,
});

function Transfers() {
  const { data: transfers } = useSuspenseQuery(q.transfers());
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const canViewStaff = useCan("staff.view");
  const staff = useQuery({ ...q.staff(), enabled: canViewStaff }).data ?? [];
  const { show = "active" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const canCreate = useCan("transfer.create");
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const fname = (id: string) => facilities.find((f) => f.facilityId === id)?.name ?? id;
  const rows = transfers.filter((t) => (show === "all" ? true : show === "closed" ? !isTransferActive(t.status) : isTransferActive(t.status)));
  const open = transfers.find((t) => t.transferId === openId) ?? null;
  const columns: Column<Transfer>[] = [
    { key: "id", header: "Transfer", cell: (t) => <><Mono className="text-foreground">{t.transferId}</Mono>{t.allocationId && <Mono className="block">{t.allocationId}</Mono>}</> },
    { key: "route", header: "Route", cell: (t) => <span className="block min-w-0"><span className="block truncate">{fname(t.sourceFacilityId)}</span><span className="block truncate text-xs text-muted-foreground">→ {fname(t.destinationFacilityId)}</span></span> },
    { key: "items", header: "Resources", hideBelow: "md", cell: (t) => <span className="text-muted-foreground">{t.items.map((i) => `${i.quantity} ${i.resourceName.toLowerCase()}`).join(", ")}</span> },
    { key: "vol", header: "Carrier", hideBelow: "lg", cell: (t) => staff.find((s) => s.userId === t.assignedVolunteerId)?.name ?? <span className="text-warn">Unassigned</span> },
    { key: "due", header: "Collect by", hideBelow: "sm", cell: (t) => <Mono>{timeAgo(t.collectionDeadline)}</Mono> },
    { key: "st", header: "Status", cell: (t) => <StatusBadge value={t.status} /> },
  ];
  return (
    <>
      <PageHeader eyebrow="Resources" title="Transfers" description="Every movement between facilities, who approved it, who carried it, and what actually arrived."
        actions={canCreate && <Button size="sm" onClick={() => setCreating(true)}><Plus /> New transfer</Button>} />
      <Panel flush>
        <div className="border-b border-border/70 p-3 sm:w-64">
          <Select value={show} onChange={(e) => void navigate({ to: ".", search: { show: e.target.value }, replace: true })} aria-label="Show"><option value="active">In progress</option><option value="closed">Closed</option><option value="all">All transfers</option></Select>
        </div>
        <DataTable columns={columns} rows={rows} rowKey={(t) => t.transferId} onRowClick={(t) => setOpenId(t.transferId)} empty={<EmptyState title="No transfers here" description="Transfers are created from a committed allocation or manually." />} />
      </Panel>
      <Sheet open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="w-full sm:max-w-lg">
          {open && <><SheetHeader className="mb-5"><SheetTitle>Transfer <span className="font-mono">{open.transferId}</span></SheetTitle><SheetDescription>Created {fmtDateTime(open.createdAt)} · updated {timeAgo(open.updatedAt)}</SheetDescription></SheetHeader>
            <TransferPanel key={`${open.transferId}-${open.version}`} transfer={open} facilities={facilities} staff={staff} /></>}
        </SheetContent>
      </Sheet>
      {creating && <CreateTransfer onClose={() => setCreating(false)} />}
    </>
  );
}

function CreateTransfer({ onClose }: { onClose: () => void }) {
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const { data: lots } = useSuspenseQuery(q.lots());
  const { data: reqs } = useSuspenseQuery(q.requirements());
  const [source, setSource] = useState(facilities[0]?.facilityId ?? "");
  const [dest, setDest] = useState(facilities[1]?.facilityId ?? "");
  const [items, setItems] = useState<{ lotId: string; quantity: string; requirementId: string }[]>([{ lotId: "", quantity: "", requirementId: "" }]);
  const [deadline, setDeadline] = useState(toLocalInput(new Date(Date.now() + 24 * 3_600_000).toISOString()));
  const [instructions, setInstructions] = useState("");
  const [problem, setProblem] = useState("");
  const srcOrg = facilities.find((f) => f.facilityId === source)?.organizationId;
  const sourceLots = lots.filter((l) => l.facilityId === source && l.availableQuantity > 0);
  const create = useAction((submit: boolean) => api.createTransfer({
    sourceFacilityId: source, destinationFacilityId: dest, collectionDeadline: fromLocalInput(deadline), instructions, submit,
    items: items.map((i) => ({ lotId: i.lotId, quantity: Number(i.quantity), requirementId: i.requirementId || null })),
  }), { success: (t) => `${t.transferId} ${t.status === "DRAFT" ? "saved as draft" : "submitted for approval"}.`, silentError: true, onDone: onClose });
  const go = (submit: boolean) => {
    if (source === dest) return setProblem("Source and destination must be different facilities.");
    if (items.some((i) => !i.lotId || !Number.isInteger(Number(i.quantity)) || Number(i.quantity) < 1)) return setProblem("Choose a lot and a whole-number quantity for every line.");
    if (new Set(items.map((i) => i.lotId)).size !== items.length) return setProblem("Each lot can appear only once.");
    setProblem("");
    create.mutate(submit);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>New transfer</DialogTitle><DialogDescription>Stock is reserved only after a coordinator approves the transfer.</DialogDescription></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Source facility" required><Select value={source} onChange={(e) => { setSource(e.target.value); setItems([{ lotId: "", quantity: "", requirementId: "" }]); }}>{facilities.map((f) => <option key={f.facilityId} value={f.facilityId}>{f.name}</option>)}</Select></Field>
          <Field label="Destination facility" required><Select value={dest} onChange={(e) => setDest(e.target.value)}>{facilities.filter((f) => f.organizationId === srcOrg).map((f) => <option key={f.facilityId} value={f.facilityId}>{f.name}</option>)}</Select></Field>
          <div className="space-y-2 sm:col-span-2">
            <p className="text-xs font-medium text-muted-foreground">Resources</p>
            {items.map((it, i) => {
              const lot = sourceLots.find((l) => l.lotId === it.lotId);
              return (
                <div key={i} className="grid grid-cols-[minmax(0,1fr)_5rem_auto] gap-2 sm:grid-cols-[minmax(0,1.5fr)_5rem_minmax(0,1fr)_auto]">
                  <Select value={it.lotId} onChange={(e) => setItems((p) => p.map((x, j) => (j === i ? { ...x, lotId: e.target.value, requirementId: "" } : x)))} aria-label="Lot"><option value="">Choose stock…</option>{sourceLots.map((l) => <option key={l.lotId} value={l.lotId}>{l.resourceName} — {l.availableQuantity} {l.unit} ({l.lotId})</option>)}</Select>
                  <TextInput type="number" min={1} max={lot?.availableQuantity} placeholder="Qty" value={it.quantity} onChange={(e) => setItems((p) => p.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} aria-label="Quantity" />
                  <Select className="hidden sm:block" value={it.requirementId} onChange={(e) => setItems((p) => p.map((x, j) => (j === i ? { ...x, requirementId: e.target.value } : x)))} aria-label="Linked requirement"><option value="">No linked requirement</option>{reqs.filter((r) => r.facilityId === dest && r.resourceId === lot?.resourceId && (r.status === "OPEN" || r.status === "PARTIALLY_FULFILLED")).map((r) => <option key={r.requirementId} value={r.requirementId}>{r.requirementId}</option>)}</Select>
                  <Button type="button" size="icon" variant="ghost" disabled={items.length === 1} onClick={() => setItems((p) => p.filter((_, j) => j !== i))} aria-label="Remove line"><Trash2 /></Button>
                </div>
              );
            })}
            <Button type="button" size="sm" variant="ghost" onClick={() => setItems((p) => [...p, { lotId: "", quantity: "", requirementId: "" }])}><Plus /> Add resource</Button>
          </div>
          <Field label="Collect by" required hint="Your local time"><TextInput type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></Field>
          <Field label="Instructions"><TextArea className="min-h-9" value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={300} /></Field>
          {problem && <p role="alert" className="text-sm text-danger sm:col-span-2">{problem}</p>}
          {create.error && <ErrorPanel error={create.error} className="sm:col-span-2" />}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="outline" disabled={create.isPending} onClick={() => go(false)}>Save draft</Button>
          <Button disabled={create.isPending} onClick={() => go(true)}>{create.isPending && <Spinner />} Submit for approval</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
