import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";
import { DataTable, EmptyState, ErrorPanel, Field, Mono, PageHeader, Panel, Select, Spinner, StatusBadge, TextInput, useAction, type Column } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CATEGORIES, categoryName, getCategory } from "@/domain/catalogue";
import { CONDITIONS, type Condition, type InventoryLot } from "@/domain/types";
import { useCan } from "@/hooks/use-me";
import { fmtDateTime, humanize } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { api } from "@/services/api";
import { q } from "@/services/api/queries";

interface Search { q?: string; facility?: string; category?: string; tracking?: string }

export const Route = createFileRoute("/_authenticated/inventory")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = {};
    for (const k of ["q", "facility", "category", "tracking"] as const) {
      const v = s[k];
      if (typeof v === "string" && v) out[k] = v;
    }
    return out;
  },
  head: () => pageHead("Inventory", "Stock lots by facility with quantities, condition, expiry and inspection status."),
  loader: ({ context: { queryClient: c } }) => Promise.all([c.ensureQueryData(q.lots()), c.ensureQueryData(q.facilities())]),
  component: Inventory,
});

function Inventory() {
  const { data: lots } = useSuspenseQuery(q.lots());
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const canWrite = useCan("inventory.write");
  const [openId, setOpenId] = useState<string | null>(null);
  const set = (patch: Search) => void navigate({ to: ".", search: (p) => ({ ...p, ...patch }), replace: true });
  const fname = (id: string) => facilities.find((f) => f.facilityId === id)?.name ?? id;
  const now = Date.now();
  const text = (search.q ?? "").toLowerCase();
  const rows = lots.filter((l) =>
    (!text || `${l.resourceName} ${l.lotId} ${l.batchNumber ?? ""}`.toLowerCase().includes(text)) &&
    (!search.facility || l.facilityId === search.facility) && (!search.category || l.category === search.category) && (!search.tracking || l.trackingType === search.tracking));
  const open = lots.find((l) => l.lotId === openId) ?? null;

  const columns: Column<InventoryLot>[] = [
    { key: "res", header: "Resource", cell: (l) => <><span className="font-medium">{l.resourceName}</span><span className="block text-xs text-muted-foreground">{categoryName(l.category)}</span></> },
    { key: "lot", header: "Lot", hideBelow: "md", cell: (l) => <Mono>{l.lotId}</Mono> },
    { key: "fac", header: "Facility", hideBelow: "lg", cell: (l) => <span className="text-muted-foreground">{fname(l.facilityId)}</span> },
    { key: "track", header: "Tracking", hideBelow: "xl", cell: (l) => (l.trackingType === "REUSABLE_ASSET" ? "Reusable asset" : "Consumable") },
    { key: "av", header: "Available", cell: (l) => <span className="tnum">{l.availableQuantity} <span className="text-muted-foreground">{l.unit}</span></span> },
    { key: "rs", header: "Reserved", hideBelow: "sm", cell: (l) => <span className="tnum">{l.reservedQuantity}</span> },
    { key: "al", header: "Sent out", hideBelow: "lg", cell: (l) => <span className="tnum">{l.allocatedQuantity}</span> },
    { key: "cond", header: "Condition", cell: (l) => <StatusBadge value={l.condition} /> },
    { key: "flag", header: "Flags", hideBelow: "md", cell: (l) => (
      <span className="flex flex-wrap gap-1">
        {l.expiryAt && new Date(l.expiryAt).getTime() <= now && <StatusBadge value="EXPIRED" />}
        {l.expiryAt && new Date(l.expiryAt).getTime() > now && <Mono>exp {l.expiryAt.slice(0, 10)}</Mono>}
        {l.inspectionStatus && l.inspectionStatus !== "PASSED" && <StatusBadge value={l.inspectionStatus} label={`Inspection ${l.inspectionStatus.toLowerCase()}`} />}
        {l.maintenanceStatus === "NEEDS_REPAIR" && <StatusBadge value="NEEDS_REPAIR" />}
      </span>) },
  ];

  return (
    <>
      <PageHeader eyebrow="Resources" title="Inventory" description="Each row is one lot at one facility. Available + reserved + allocated always equals the lot total."
        actions={canWrite && <Button asChild size="sm"><Link to="/resources/new"><Plus /> Register stock</Link></Button>} />
      <Panel flush>
        <div className="grid gap-2 border-b border-border/70 p-3 sm:grid-cols-2 lg:grid-cols-4">
          <TextInput placeholder="Search resource, lot or batch" value={search.q ?? ""} onChange={(e) => set({ q: e.target.value })} aria-label="Search inventory" />
          <Select value={search.facility ?? ""} onChange={(e) => set({ facility: e.target.value })} aria-label="Facility"><option value="">All facilities</option>{facilities.map((f) => <option key={f.facilityId} value={f.facilityId}>{f.name}</option>)}</Select>
          <Select value={search.category ?? ""} onChange={(e) => set({ category: e.target.value })} aria-label="Category"><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          <Select value={search.tracking ?? ""} onChange={(e) => set({ tracking: e.target.value })} aria-label="Tracking type"><option value="">Consumables and assets</option><option value="CONSUMABLE">Consumables</option><option value="REUSABLE_ASSET">Reusable assets</option></Select>
        </div>
        <DataTable columns={columns} rows={rows} rowKey={(l) => l.lotId} onRowClick={(l) => setOpenId(l.lotId)}
          empty={<EmptyState title="No stock matches these filters" action={canWrite ? <Button asChild size="sm"><Link to="/resources/new">Register stock</Link></Button> : undefined} />} />
      </Panel>
      <Sheet open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="w-full sm:max-w-md">
          {open && <LotDetail key={`${open.lotId}-${open.version}`} lot={open} facilityName={fname(open.facilityId)} />}
        </SheetContent>
      </Sheet>
    </>
  );
}

function LotDetail({ lot, facilityName }: { lot: InventoryLot; facilityName: string }) {
  const canWrite = useCan("inventory.write");
  const canCorrect = useCan("inventory.correct");
  const asset = lot.trackingType === "REUSABLE_ASSET";
  const cat = getCategory(lot.category);
  const [condition, setCondition] = useState<Condition>(lot.condition);
  const [inspection, setInspection] = useState(lot.inspectionStatus ?? "PASSED");
  const [maintenance, setMaintenance] = useState(lot.maintenanceStatus ?? "SERVICEABLE");
  const [corrected, setCorrected] = useState("");
  const [reason, setReason] = useState("");
  const save = useAction(() => api.updateLot(lot.lotId, {
    version: lot.version, condition, ...(asset ? { inspectionStatus: inspection, maintenanceStatus: maintenance } : {}),
    ...(corrected !== "" ? { correctedAvailable: Number(corrected), correctionReason: reason } : {}),
  }), { success: (l) => `${l.lotId} updated.`, silentError: true });
  return (
    <>
      <SheetHeader><SheetTitle>{lot.resourceName}</SheetTitle><SheetDescription><Mono>{lot.lotId}</Mono> · {facilityName}</SheetDescription></SheetHeader>
      <div className="mt-5 grid grid-cols-4 gap-2 text-center">
        {[["Total", lot.totalQuantity], ["Available", lot.availableQuantity], ["Reserved", lot.reservedQuantity], ["Sent out", lot.allocatedQuantity]].map(([l, v]) => <div key={l} className="rounded-md bg-muted px-1 py-2"><p className="text-lg font-semibold tnum">{v}</p><p className="text-[0.65rem] text-muted-foreground">{l}</p></div>)}
      </div>
      <dl className="mt-5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-muted-foreground">Tracking</dt><dd>{asset ? "Reusable asset" : "Consumable"} · {lot.unit}</dd>
        <dt className="text-muted-foreground">Source</dt><dd>{humanize(lot.source)}{lot.sourceNote && ` — ${lot.sourceNote}`}</dd>
        {lot.expiryAt && <><dt className="text-muted-foreground">Expiry</dt><dd><Mono className="text-foreground">{lot.expiryAt.slice(0, 10)}</Mono></dd></>}
        {lot.batchNumber && <><dt className="text-muted-foreground">Batch</dt><dd><Mono className="text-foreground">{lot.batchNumber}</Mono></dd></>}
        {Object.entries(lot.attributes).map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{cat?.attributes.find((a) => a.key === k)?.label ?? humanize(k)}</dt><dd>{v}</dd></div>)}
        <dt className="text-muted-foreground">Updated</dt><dd><Mono>{fmtDateTime(lot.updatedAt)} · v{lot.version}</Mono></dd>
      </dl>
      {canWrite ? (
        <form className="mt-6 space-y-4 border-t border-border pt-5" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
          <Field label="Condition"><Select value={condition} onChange={(e) => setCondition(e.target.value as Condition)}>{CONDITIONS.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}</Select></Field>
          {asset && <div className="grid grid-cols-2 gap-3">
            <Field label="Inspection"><Select value={inspection} onChange={(e) => setInspection(e.target.value as typeof inspection)}><option value="PASSED">Passed</option><option value="DUE">Due</option><option value="FAILED">Failed</option></Select></Field>
            <Field label="Maintenance"><Select value={maintenance} onChange={(e) => setMaintenance(e.target.value as typeof maintenance)}><option value="SERVICEABLE">Serviceable</option><option value="NEEDS_REPAIR">Needs repair</option></Select></Field>
          </div>}
          {canCorrect && <div className="grid grid-cols-2 gap-3">
            <Field label="Correct available to" hint="Leave empty for no correction"><TextInput type="number" min={0} value={corrected} onChange={(e) => setCorrected(e.target.value)} /></Field>
            <Field label="Reason for correction"><TextInput value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} /></Field>
          </div>}
          {save.error && <ErrorPanel error={save.error} />}
          <Button type="submit" disabled={save.isPending}>{save.isPending && <Spinner />} Save changes</Button>
        </form>
      ) : <p className="mt-6 border-t border-border pt-4 text-sm text-muted-foreground">Your role can view stock but not change it.</p>}
    </>
  );
}
