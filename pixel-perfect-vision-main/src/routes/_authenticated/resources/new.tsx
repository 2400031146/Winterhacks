import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Info } from "lucide-react";
import { useMemo, useState } from "react";
import { ErrorPanel, Field, PageHeader, Panel, Select, Spinner, StatusBadge, TextInput, useAction } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { CONDITIONS, type Condition, type InventoryLot, type LotSource } from "@/domain/types";
import { useCan } from "@/hooks/use-me";
import { humanize } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { api } from "@/services/api";
import { q } from "@/services/api/queries";

export const Route = createFileRoute("/_authenticated/resources/new")({
  head: () => pageHead("Register stock", "Register donated, purchased or received stock with category-specific details."),
  loader: ({ context: { queryClient: c } }) => Promise.all([c.ensureQueryData(q.catalogue()), c.ensureQueryData(q.facilities())]),
  component: RegisterStock,
});

const SOURCES: { value: LotSource; label: string; hint: string }[] = [
  { value: "DONATION", label: "Donation", hint: "Items given to the organization" },
  { value: "PURCHASE", label: "Purchase / incoming stock", hint: "Bought or supplied stock" },
  { value: "CORRECTION", label: "Stock correction", hint: "Found stock; needs correction permission" },
];

function RegisterStock() {
  const { data: cat } = useSuspenseQuery(q.catalogue());
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const navigate = useNavigate();
  const canCorrect = useCan("inventory.correct");
  const [source, setSource] = useState<LotSource>("DONATION");
  const [sourceNote, setSourceNote] = useState("");
  const [facilityId, setFacilityId] = useState(facilities[0]?.facilityId ?? "");
  const [categoryId, setCategoryId] = useState(cat.categories[0]?.id ?? "");
  const resources = useMemo(() => cat.resources.filter((r) => r.category === categoryId), [cat, categoryId]);
  const [resourceId, setResourceId] = useState(resources[0]?.resourceId ?? "");
  const [quantity, setQuantity] = useState("");
  const [condition, setCondition] = useState<Condition>("GOOD");
  const [attributes, setAttributes] = useState<Record<string, string>>({});
  const [expiry, setExpiry] = useState("");
  const [batch, setBatch] = useState("");
  const [inspection, setInspection] = useState<NonNullable<InventoryLot["inspectionStatus"]>>("PASSED");
  const [maintenance, setMaintenance] = useState<NonNullable<InventoryLot["maintenanceStatus"]>>("SERVICEABLE");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const category = cat.categories.find((c) => c.id === categoryId);
  const resource = cat.resources.find((r) => r.resourceId === resourceId);
  const asset = resource?.trackingType === "REUSABLE_ASSET";

  const save = useAction(() => api.createLot({
    facilityId, resourceId, quantity: Number(quantity), condition, attributes, expiryAt: category?.expiryTracked && expiry ? new Date(`${expiry}T23:59:59Z`).toISOString() : null,
    batchNumber: batch.trim() || null, source, sourceNote: sourceNote.trim(), inspectionStatus: asset ? inspection : null, maintenanceStatus: asset ? maintenance : null,
  }), {
    success: (l) => `${l.totalQuantity} ${l.unit} of ${l.resourceName.toLowerCase()} registered as ${l.lotId}.`, silentError: true,
    onDone: (l) => void navigate({ to: "/inventory", search: { facility: l.facilityId } }),
  });

  const validate = () => {
    const e: Record<string, string> = {};
    if (!facilityId) e["facility"] = "Choose where the stock is held";
    if (!resource) e["resource"] = "Choose a resource";
    if (!Number.isInteger(Number(quantity)) || Number(quantity) < 1) e["quantity"] = "Enter a whole number of at least 1";
    if (source === "CORRECTION" && !sourceNote.trim()) e["sourceNote"] = "Add a reason for this stock correction";
    for (const a of category?.attributes ?? []) if (a.required && !attributes[a.key]?.trim()) e[a.key] = `${a.label} is required`;
    if (category?.batchTracked && !batch.trim()) e["batch"] = "Batch number is required for this resource";
    if (category?.expiryTracked) {
      if (!expiry) e["expiry"] = "Expiry date is required for this category";
      else if (new Date(`${expiry}T23:59:59Z`).getTime() <= Date.now()) e["expiry"] = "Expired stock cannot be registered";
    }
    if (attributes["packaging"] === "Damaged") e["packaging"] = "Damaged packaging does not meet the acceptance rule";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  return (
    <>
      <Link to="/resources" className="mb-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" /> Resource intelligence</Link>
      <PageHeader eyebrow="Resources" title="Register stock" description="The form adapts to the resource category. Everything is validated again by the server before it is saved." />
      <form className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]" noValidate onSubmit={(e) => { e.preventDefault(); if (validate()) save.mutate(undefined); }}>
        <div className="space-y-5">
          <Panel title="1 · Where it came from">
            <div className="grid gap-2 sm:grid-cols-2">
              {SOURCES.filter((s) => s.value !== "CORRECTION" || canCorrect).map((s) => (
                <label key={s.value} className={`cursor-pointer rounded-lg border p-3 text-sm transition-colors ${source === s.value ? "border-primary bg-primary/10" : "border-border hover:bg-accent"}`}>
                  <input type="radio" name="source" className="sr-only" checked={source === s.value} onChange={() => setSource(s.value)} />
                  <span className="block font-medium">{s.label}</span><span className="text-xs text-muted-foreground">{s.hint}</span>
                </label>
              ))}
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Held at" required error={errors["facility"]}><Select value={facilityId} onChange={(e) => setFacilityId(e.target.value)}>{facilities.map((f) => <option key={f.facilityId} value={f.facilityId}>{f.name}</option>)}</Select></Field>
              <Field label={source === "CORRECTION" ? "Correction reason" : "Source reference"} required={source === "CORRECTION"} error={errors["sourceNote"]} hint={source === "CORRECTION" ? "Explain the stock correction." : "Donor group, order number or note. No personal details."}><TextInput value={sourceNote} onChange={(e) => setSourceNote(e.target.value)} maxLength={120} /></Field>
            </div>
          </Panel>

          <Panel title="2 · What it is">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Category" required><Select value={categoryId} onChange={(e) => { const id = e.target.value; setCategoryId(id); setResourceId(cat.resources.find((r) => r.category === id)?.resourceId ?? ""); setAttributes({}); setErrors({}); }}>{cat.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
              <Field label="Resource" required error={errors["resource"]}><Select value={resourceId} onChange={(e) => setResourceId(e.target.value)}>{resources.map((r) => <option key={r.resourceId} value={r.resourceId}>{r.name}</option>)}</Select></Field>
              <Field label={`Quantity${resource ? ` (${resource.unit})` : ""}`} required error={errors["quantity"]}><TextInput type="number" min={1} inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field>
              <Field label="Condition" required><Select value={condition} onChange={(e) => setCondition(e.target.value as Condition)}>{CONDITIONS.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}</Select></Field>
            </div>
          </Panel>

          <Panel title={`3 · ${category?.short ?? "Category"} details`}>
            <div className="grid gap-4 sm:grid-cols-2">
              {category?.attributes.map((a) => (
                <Field key={a.key} label={a.label} required={!!a.required} error={errors[a.key]}>
                  {a.type === "select" ? (
                    <Select value={attributes[a.key] ?? ""} onChange={(e) => setAttributes((p) => ({ ...p, [a.key]: e.target.value }))}><option value="">Choose…</option>{a.options?.map((o) => <option key={o} value={o}>{o}</option>)}</Select>
                  ) : <TextInput type={a.type === "date" ? "date" : "text"} value={attributes[a.key] ?? ""} onChange={(e) => setAttributes((p) => ({ ...p, [a.key]: e.target.value }))} maxLength={120} />}
                </Field>
              ))}
              {category?.expiryTracked && <Field label="Expiry date" required error={errors["expiry"]}><TextInput type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></Field>}
              {category?.batchTracked && <Field label="Batch number" required error={errors["batch"]}><TextInput value={batch} onChange={(e) => setBatch(e.target.value)} maxLength={40} className="font-mono" /></Field>}
              {asset && <>
                <Field label="Inspection" required><Select value={inspection} onChange={(e) => setInspection(e.target.value as typeof inspection)}><option value="PASSED">Passed</option><option value="DUE">Due</option><option value="FAILED">Failed</option></Select></Field>
                <Field label="Maintenance requirement" required><Select value={maintenance} onChange={(e) => setMaintenance(e.target.value as typeof maintenance)}><option value="SERVICEABLE">Serviceable</option><option value="NEEDS_REPAIR">Needs repair</option></Select></Field>
              </>}
            </div>
          </Panel>
          {save.error && <ErrorPanel error={save.error} />}
          <div className="flex gap-2"><Button type="submit" disabled={save.isPending}>{save.isPending && <Spinner />} Register stock</Button><Button asChild type="button" variant="ghost"><Link to="/inventory">Cancel</Link></Button></div>
        </div>

        <aside className="space-y-5">
          <Panel variant="glass" title="How this will be tracked">
            <div className="space-y-3 text-sm">
              <StatusBadge value="x" tone="info" label={asset ? "Reusable asset" : "Consumable"} />
              <p className="text-muted-foreground">{asset
                ? "Counted as individual assets with condition, inspection and maintenance status. Assets that fail inspection or need repair are never offered for allocation."
                : "Tracked by quantity: total, available, reserved and allocated. Stock is used up as it is distributed."}</p>
              <div><p className="eyebrow mb-1">Acceptance rule</p><p>{category?.acceptance}</p></div>
              <div><p className="eyebrow mb-1">Storage</p><p>{category?.storage}</p></div>
            </div>
          </Panel>
          {categoryId === "firstaid" && <p className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/10 p-3 text-xs"><Info className="mt-0.5 size-3.5 shrink-0 text-warn" />Clinical medicines, controlled substances and professional medical equipment must not be registered here as general donations.</p>}
        </aside>
      </form>
    </>
  );
}
