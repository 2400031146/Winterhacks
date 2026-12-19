import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { DataTable, Metric, Mono, PageHeader, Panel, StatusBadge, type Column } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { CATEGORIES, categoryName } from "@/domain/catalogue";
import { isTransferActive } from "@/domain/workflows";
import { CONDITIONS, PRIORITIES, type InventoryLot } from "@/domain/types";
import { useCan } from "@/hooks/use-me";
import { humanize } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";
import { q } from "@/services/api/queries";

const VIEWS = [["category", "By category"], ["shelter", "By shelter"], ["organization", "By organization"], ["condition", "By condition"], ["urgency", "By urgency"]] as const;
const LOW_STOCK = 0.25; // share of a lot still available below which it is flagged
const EXPIRING_DAYS = 30;

export const Route = createFileRoute("/_authenticated/resources/")({
  validateSearch: (s: Record<string, unknown>): { view?: string } => (typeof s["view"] === "string" ? { view: s["view"] } : {}),
  head: () => pageHead("Resource intelligence", "Stock, reservations, expiring lots and unmet requirements across the network."),
  loader: ({ context: { queryClient: c } }) => Promise.all([c.ensureQueryData(q.lots()), c.ensureQueryData(q.requirements()), c.ensureQueryData(q.transfers()), c.ensureQueryData(q.facilities()), c.ensureQueryData(q.organizations())]),
  component: Resources,
});

interface Row { key: string; label: string; lots: number; available: number; reserved: number; open: number; need: number }

function Resources() {
  const { data: lots } = useSuspenseQuery(q.lots());
  const { data: reqs } = useSuspenseQuery(q.requirements());
  const { data: transfers } = useSuspenseQuery(q.transfers());
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const { data: orgs } = useSuspenseQuery(q.organizations());
  const { view = "category" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const canWrite = useCan("inventory.write");
  const now = Date.now();
  const openReqs = reqs.filter((r) => r.status === "OPEN" || r.status === "PARTIALLY_FULFILLED");
  const expired = lots.filter((l) => l.expiryAt && new Date(l.expiryAt).getTime() <= now);
  const expiring = lots.filter((l) => l.expiryAt && new Date(l.expiryAt).getTime() > now && new Date(l.expiryAt).getTime() - now < EXPIRING_DAYS * 86_400_000);
  const low = lots.filter((l) => l.totalQuantity > 0 && l.availableQuantity / l.totalQuantity < LOW_STOCK && !expired.includes(l));

  const group = (lotKey: (l: InventoryLot) => string, reqKey: (r: (typeof reqs)[number]) => string | null, labels: [string, string][]): Row[] =>
    labels.map(([key, label]) => {
      const ls = lots.filter((l) => lotKey(l) === key);
      const rs = openReqs.filter((r) => reqKey(r) === key);
      return { key, label, lots: ls.length, available: ls.reduce((n, l) => n + l.availableQuantity, 0), reserved: ls.reduce((n, l) => n + l.reservedQuantity, 0), open: rs.length, need: rs.reduce((n, r) => n + r.remainingQuantity, 0) };
    }).filter((r) => r.lots || r.open);

  const rows: Row[] =
    view === "shelter" ? group((l) => l.facilityId, (r) => r.facilityId, facilities.map((f) => [f.facilityId, f.name]))
    : view === "organization" ? group((l) => l.organizationId, (r) => r.organizationId, orgs.map((o) => [o.organizationId, o.name]))
    : view === "condition" ? group((l) => l.condition, () => null, CONDITIONS.map((c) => [c, humanize(c)]))
    : view === "urgency" ? PRIORITIES.map((p) => { const rs = openReqs.filter((r) => r.priority === p); return { key: p, label: humanize(p), lots: 0, available: 0, reserved: 0, open: rs.length, need: rs.reduce((n, r) => n + r.remainingQuantity, 0) }; })
    : group((l) => l.category, (r) => r.category, CATEGORIES.map((c) => [c.id, c.name]));

  const urgency = view === "urgency";
  const columns: Column<Row>[] = [
    { key: "l", header: VIEWS.find(([k]) => k === view)?.[1].replace("By ", "") ?? "Group", cell: (r) => urgency ? <StatusBadge value={r.key} /> : <span className="font-medium">{r.label}</span> },
    ...(urgency ? [] : [
      { key: "lots", header: "Stock records", cell: (r: Row) => <span className="tnum">{r.lots}</span> },
      { key: "av", header: "Available units", cell: (r: Row) => <span className="tnum">{r.available}</span> },
      { key: "rs", header: "Reserved units", hideBelow: "sm" as const, cell: (r: Row) => <span className="tnum">{r.reserved}</span> },
    ]),
    { key: "op", header: "Open requirements", cell: (r) => <span className={cn("tnum", r.open && "text-warn")}>{r.open}</span> },
    { key: "nd", header: "Units still needed", cell: (r) => <span className="tnum">{r.need}</span> },
  ];
  const lotCols: Column<InventoryLot>[] = [
    { key: "r", header: "Resource", cell: (l) => <><span className="font-medium">{l.resourceName}</span><span className="block text-xs text-muted-foreground">{facilities.find((f) => f.facilityId === l.facilityId)?.name}</span></> },
    { key: "lot", header: "Lot", hideBelow: "sm", cell: (l) => <Mono>{l.lotId}{l.batchNumber ? ` · ${l.batchNumber}` : ""}</Mono> },
    { key: "q", header: "Available", cell: (l) => <span className="tnum">{l.availableQuantity} {l.unit}</span> },
    { key: "e", header: "Expiry", cell: (l) => <Mono>{l.expiryAt?.slice(0, 10)}</Mono> },
    { key: "s", header: "", cell: (l) => <StatusBadge value={expired.includes(l) ? "EXPIRED" : "STALE"} label={expired.includes(l) ? "Expired" : "Expiring soon"} /> },
  ];

  return (
    <>
      <PageHeader eyebrow="Resources" title="Resource intelligence" description="What the network holds, what is spoken for, and what is still needed."
        actions={canWrite && <Button asChild size="sm"><Link to="/resources/new"><Plus /> Register stock</Link></Button>} />
      <section className="glass mb-5 grid grid-cols-2 gap-x-4 gap-y-5 rounded-xl p-4 sm:grid-cols-4 xl:grid-cols-7" aria-label="Resource metrics">
        <Metric label="Stock records" value={lots.length} />
        <Metric label="Available" value={lots.reduce((n, l) => n + l.availableQuantity, 0)} hint="units, all types" />
        <Metric label="Reserved" value={lots.reduce((n, l) => n + l.reservedQuantity, 0)} hint="units" />
        <Metric label="Low stock" value={low.length} hint={`lots under ${LOW_STOCK * 100}% left`} tone={low.length ? "warn" : undefined} />
        <Metric label="Expiring" value={expiring.length} hint={`within ${EXPIRING_DAYS} days`} tone={expiring.length ? "warn" : undefined} />
        <Metric label="Unfulfilled" value={openReqs.length} hint="requirements" tone={openReqs.length ? "warn" : undefined} />
        <Metric label="Transfers" value={transfers.filter((t) => isTransferActive(t.status)).length} hint="pending" />
      </section>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel flush title="Stock and need" actions={
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Group by">
            {VIEWS.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => void navigate({ to: ".", search: { view: k }, replace: true })} className={cn("rounded-md px-2 py-1 text-xs", view === k ? "bg-primary/15 font-medium" : "text-muted-foreground hover:bg-accent")}>{label}</button>)}
          </div>}>
          <DataTable columns={columns} rows={rows} rowKey={(r) => r.key} />
        </Panel>
        <div className="space-y-5">
          <Panel flush title="Expiring and expired lots" description="Expired lots are never offered by the allocation engine.">
            <DataTable columns={lotCols} rows={[...expired, ...expiring]} rowKey={(l) => l.lotId} empty={<p className="px-4 py-8 text-center text-sm text-muted-foreground">No lots expire within {EXPIRING_DAYS} days.</p>} />
          </Panel>
          <Panel flush title="Most urgent unmet requirements" actions={<Button asChild size="sm" variant="ghost"><Link to="/requirements">All requirements</Link></Button>}>
            <ul className="divide-y divide-border/60">
              {[...openReqs].sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) || a.neededBy.localeCompare(b.neededBy)).slice(0, 6).map((r) => (
                <li key={r.requirementId} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <span className="min-w-0"><span className="block truncate">{r.remainingQuantity} {r.unit} · {r.resourceName}</span><span className="text-xs text-muted-foreground">{facilities.find((f) => f.facilityId === r.facilityId)?.name} · {categoryName(r.category)}</span></span>
                  <StatusBadge value={r.priority} />
                </li>
              ))}
              {openReqs.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted-foreground">Every requirement is fulfilled.</li>}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
