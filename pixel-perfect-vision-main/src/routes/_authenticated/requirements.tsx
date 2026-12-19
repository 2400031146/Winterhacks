import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { GitBranch, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { DataTable, EmptyState, ErrorPanel, Field, Mono, PageHeader, Panel, Select, Spinner, StatusBadge, TextArea, TextInput, useAction, type Column } from "@/components/common/ui";
import { ConfirmDialog } from "@/components/features/dialogs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { categoryName } from "@/domain/catalogue";
import { CONDITIONS, PRIORITIES, type Condition, type Priority, type Requirement } from "@/domain/types";
import { useCan } from "@/hooks/use-me";
import { fromLocalInput, humanize, timeAgo, toLocalInput } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { api } from "@/services/api";
import { q } from "@/services/api/queries";

export const Route = createFileRoute("/_authenticated/requirements")({
  validateSearch: (s: Record<string, unknown>): { status?: string; facility?: string } => ({
    ...(typeof s["status"] === "string" && s["status"] ? { status: s["status"] } : {}),
    ...(typeof s["facility"] === "string" && s["facility"] ? { facility: s["facility"] } : {}),
  }),
  head: () => pageHead("Requests and shortages", "Structured resource requirements submitted by shelters and their fulfillment status."),
  loader: ({ context: { queryClient: c } }) => Promise.all([c.ensureQueryData(q.requirements()), c.ensureQueryData(q.facilities()), c.ensureQueryData(q.catalogue())]),
  component: Requirements,
});

function Requirements() {
  const { data: reqs } = useSuspenseQuery(q.requirements());
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const canWrite = useCan("requirement.write");
  const canPlan = useCan("allocation.plan");
  const [creating, setCreating] = useState(false);
  const [cancelling, setCancelling] = useState<Requirement | null>(null);
  const fname = (id: string) => facilities.find((f) => f.facilityId === id)?.name ?? id;
  const cancel = useAction((id: string) => api.cancelRequirement(id), { success: (r) => `${r.requirementId} cancelled.`, onDone: () => setCancelling(null) });
  const status = search.status ?? "ACTIVE";
  const rows = reqs
    .filter((r) => (status === "ALL" ? true : status === "ACTIVE" ? r.status === "OPEN" || r.status === "PARTIALLY_FULFILLED" : r.status === status) && (!search.facility || r.facilityId === search.facility))
    .sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) || a.neededBy.localeCompare(b.neededBy));

  const columns: Column<Requirement>[] = [
    { key: "res", header: "Requirement", cell: (r) => <><span className="font-medium">{r.requestedQuantity} {r.unit} · {r.resourceName}</span><span className="block text-xs text-muted-foreground"><Mono>{r.requirementId}</Mono> · {categoryName(r.category)}</span></> },
    { key: "fac", header: "Destination", hideBelow: "md", cell: (r) => <span className="text-muted-foreground">{fname(r.facilityId)}</span> },
    { key: "attr", header: "Must match", hideBelow: "lg", cell: (r) => <span className="text-xs text-muted-foreground">{[...Object.entries(r.requiredAttributes).map(([k, v]) => `${k}: ${v}`), `condition ≥ ${r.minCondition.toLowerCase()}`].join(" · ")}</span> },
    { key: "pri", header: "Priority", cell: (r) => <StatusBadge value={r.priority} /> },
    { key: "due", header: "Needed by", hideBelow: "sm", cell: (r) => <><Mono>{r.neededBy.slice(0, 10)}</Mono><span className="block text-xs text-muted-foreground">{timeAgo(r.neededBy)}</span></> },
    { key: "prog", header: "Fulfillment", cell: (r) => {
      const got = r.requestedQuantity - r.remainingQuantity;
      return <div className="min-w-24"><div className="flex h-1.5 overflow-hidden rounded-full bg-muted"><span className="bg-ok" style={{ width: `${(got / r.requestedQuantity) * 100}%` }} /><span className="bg-info" style={{ width: `${(r.pledgedQuantity / r.requestedQuantity) * 100}%` }} /></div><span className="mt-1 block text-xs text-muted-foreground tnum">{got} received · {r.pledgedQuantity} on the way</span></div>;
    } },
    { key: "st", header: "Status", cell: (r) => <StatusBadge value={r.status} /> },
    { key: "act", header: "", className: "text-right", cell: (r) => canWrite && (r.status === "OPEN" || r.status === "PARTIALLY_FULFILLED") ? <Button size="sm" variant="ghost" onClick={() => setCancelling(r)}>Cancel</Button> : null },
  ];

  return (
    <>
      <PageHeader eyebrow="Resources" title="Requests and shortages" description="What each shelter needs, the attributes it must match, and how much has arrived."
        actions={<>{canPlan && <Button asChild size="sm" variant="outline"><Link to="/allocations"><GitBranch /> Open allocation workbench</Link></Button>}{canWrite && <Button size="sm" onClick={() => setCreating(true)}><Plus /> New requirement</Button>}</>} />
      <Panel flush>
        <div className="grid gap-2 border-b border-border/70 p-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select value={status} onChange={(e) => void navigate({ to: ".", search: (p) => ({ ...p, status: e.target.value }), replace: true })} aria-label="Status">
            <option value="ACTIVE">Open and partially fulfilled</option>{["OPEN", "PARTIALLY_FULFILLED", "FULFILLED", "CANCELLED"].map((s) => <option key={s} value={s}>{humanize(s)}</option>)}<option value="ALL">All statuses</option>
          </Select>
          <Select value={search.facility ?? ""} onChange={(e) => void navigate({ to: ".", search: (p) => ({ ...p, facility: e.target.value }), replace: true })} aria-label="Facility"><option value="">All facilities</option>{facilities.map((f) => <option key={f.facilityId} value={f.facilityId}>{f.name}</option>)}</Select>
        </div>
        <DataTable columns={columns} rows={rows} rowKey={(r) => r.requirementId} empty={<EmptyState title="No requirements match" description="Shelters submit what they need here; coordinators match it to stock." />} />
      </Panel>
      {creating && <CreateRequirement onClose={() => setCreating(false)} />}
      <ConfirmDialog open={!!cancelling} pending={cancel.isPending} title={`Cancel ${cancelling?.requirementId ?? ""}?`} description="The requirement is closed and will no longer be matched to stock." confirmLabel="Cancel requirement"
        onCancel={() => setCancelling(null)} onConfirm={() => cancelling && cancel.mutate(cancelling.requirementId)} />
    </>
  );
}

function CreateRequirement({ onClose }: { onClose: () => void }) {
  const { data: cat } = useSuspenseQuery(q.catalogue());
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const [facilityId, setFacilityId] = useState(facilities[0]?.facilityId ?? "");
  const [categoryId, setCategoryId] = useState(cat.categories[0]?.id ?? "");
  const resources = useMemo(() => cat.resources.filter((r) => r.category === categoryId), [cat, categoryId]);
  const [resourceId, setResourceId] = useState(resources[0]?.resourceId ?? "");
  const [quantity, setQuantity] = useState("");
  const [priority, setPriority] = useState<Priority>("MEDIUM");
  const [minCondition, setMinCondition] = useState<Condition>("FAIR");
  const [attrs, setAttrs] = useState<Record<string, string>>({});
  const [neededBy, setNeededBy] = useState(toLocalInput(new Date(Date.now() + 48 * 3_600_000).toISOString()));
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const category = cat.categories.find((c) => c.id === categoryId);
  const resource = cat.resources.find((r) => r.resourceId === resourceId);
  const create = useAction(() => api.createRequirement({ facilityId, resourceId, quantity: Number(quantity), priority, requiredAttributes: attrs, minCondition, neededBy: fromLocalInput(neededBy), notes }), {
    success: (r) => `${r.requirementId} submitted.`, silentError: true, onDone: onClose,
  });
  const submit = () => {
    const e: Record<string, string> = {};
    if (!Number.isInteger(Number(quantity)) || Number(quantity) < 1) e["quantity"] = "Enter a whole number of at least 1";
    if (!neededBy || new Date(neededBy).getTime() <= Date.now()) e["neededBy"] = "Choose a time in the future";
    if (notes.trim().length < 5) e["notes"] = "Add a short justification";
    setErrors(e);
    if (!Object.keys(e).length) create.mutate(undefined);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>New resource requirement</DialogTitle><DialogDescription>Stock is matched only if it meets every attribute and the minimum condition you set here.</DialogDescription></DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <Field label="Destination facility" required className="sm:col-span-2"><Select value={facilityId} onChange={(e) => setFacilityId(e.target.value)}>{facilities.map((f) => <option key={f.facilityId} value={f.facilityId}>{f.name}</option>)}</Select></Field>
          <Field label="Category" required><Select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setResourceId(cat.resources.find((r) => r.category === e.target.value)?.resourceId ?? ""); setAttrs({}); }}>{cat.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Resource" required><Select value={resourceId} onChange={(e) => setResourceId(e.target.value)}>{resources.map((r) => <option key={r.resourceId} value={r.resourceId}>{r.name}</option>)}</Select></Field>
          <Field label={`Quantity${resource ? ` (${resource.unit})` : ""}`} required error={errors["quantity"]}><TextInput type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field>
          <Field label="Priority" required><Select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>{PRIORITIES.map((p) => <option key={p} value={p}>{humanize(p)}</option>)}</Select></Field>
          {category?.attributes.filter((a) => a.matchable).map((a) => (
            <Field key={a.key} label={`Required ${a.label.toLowerCase()}`} hint="Leave as any if it does not matter">
              <Select value={attrs[a.key] ?? ""} onChange={(e) => setAttrs((p) => ({ ...p, [a.key]: e.target.value }))}><option value="">Any</option>{a.options?.map((o) => <option key={o} value={o}>{o}</option>)}</Select>
            </Field>
          ))}
          <Field label="Minimum acceptable condition" required><Select value={minCondition} onChange={(e) => setMinCondition(e.target.value as Condition)}>{CONDITIONS.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}</Select></Field>
          <Field label="Needed by" required error={errors["neededBy"]} hint="Your local time"><TextInput type="datetime-local" value={neededBy} onChange={(e) => setNeededBy(e.target.value)} /></Field>
          <Field label="Justification or notes" required error={errors["notes"]} className="sm:col-span-2"><TextArea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={400} /></Field>
          {create.error && <ErrorPanel error={create.error} className="sm:col-span-2" />}
          <DialogFooter className="sm:col-span-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending && <Spinner />} Submit requirement</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
