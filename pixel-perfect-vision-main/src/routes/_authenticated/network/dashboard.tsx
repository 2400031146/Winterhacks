import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, X } from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";
import { CapacityBar, EmptyState, Metric, Mono, PageHeader, Panel, StaleNote, StatusBadge } from "@/components/common/ui";
import { ActionLink } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { availableBeds } from "@/domain/capacity";
import { isIncidentOpen, isTransferActive } from "@/domain/workflows";
import { FACILITY_TYPE_LABEL } from "@/domain/types";
import { fmtDateTime, timeAgo } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";
import { DEMO_MODE } from "@/services/api";
import { q } from "@/services/api/queries";

const NetworkMap = lazy(() => import("@/components/maps/NetworkMap"));

export const Route = createFileRoute("/_authenticated/network/dashboard")({
  head: () => pageHead("Network command center", "Live view of shelter capacity, shortages, incidents and transfers across the network."),
  loader: ({ context: { queryClient: c } }) =>
    Promise.all([c.ensureQueryData(q.dashboard()), c.ensureQueryData(q.facilities()), c.ensureQueryData(q.transfers()), c.ensureQueryData(q.requirements()), c.ensureQueryData(q.incidents()), c.ensureQueryData(q.audit()), c.ensureQueryData(q.utilities())]),
  component: Dashboard,
});

function Dashboard() {
  const { data: dash } = useSuspenseQuery(q.dashboard());
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const { data: transfers } = useSuspenseQuery(q.transfers());
  const { data: requirements } = useSuspenseQuery(q.requirements());
  const { data: incidents } = useSuspenseQuery(q.incidents());
  const { data: audit } = useSuspenseQuery(q.audit());
  const { data: utilities } = useSuspenseQuery(q.utilities());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const m = dash.metrics;

  const shortages = useMemo(() => {
    const out: Record<string, number> = {};
    for (const r of requirements) if (r.status === "OPEN" || r.status === "PARTIALLY_FULFILLED") out[r.facilityId] = (out[r.facilityId] ?? 0) + 1;
    return out;
  }, [requirements]);
  const openIncidents = useMemo(() => {
    const out: Record<string, number> = {};
    for (const i of incidents) if (isIncidentOpen(i.status)) out[i.facilityId] = (out[i.facilityId] ?? 0) + 1;
    return out;
  }, [incidents]);
  const active = useMemo(() => transfers.filter((t) => isTransferActive(t.status)), [transfers]);
  const selected = facilities.find((f) => f.facilityId === selectedId) ?? null;
  const usable = m.totalBeds;

  return (
    <>
      <PageHeader eyebrow="Network command center" title="Network overview"
        description={`${m.totalShelters} shelters · figures as of ${fmtDateTime(dash.generatedAt)}`}
        actions={<Button asChild size="sm"><Link to="/capacity">Find a placement <ArrowRight /></Link></Button>} />

      <section className="glass mb-5 rounded-xl" aria-label="Network metrics">
        <div className="grid grid-cols-2 divide-border/70 sm:grid-cols-4 xl:grid-cols-8 [&>*]:border-b [&>*]:border-border/60 [&>*]:p-3.5 xl:[&>*]:border-b-0 xl:[&>*]:border-r xl:[&>*:last-child]:border-r-0">
          <Metric label="Shelters" value={m.totalShelters} hint="registered" />
          <Metric label="Operational" value={m.operationalShelters} hint={`of ${m.totalShelters}`} tone={m.operationalShelters < m.totalShelters ? "warn" : "ok"} />
          <Metric label="Occupied" value={m.occupied} hint={usable ? `of ${usable} beds` : "no beds"} />
          <Metric label="Available" value={m.available} hint="places now" tone="ok" />
          <Metric label="Reserved" value={m.reserved} hint="held places" />
          <Metric label="Shortages" value={m.openShortages} hint="open requirements" tone={m.openShortages ? "warn" : undefined} />
          <Metric label="Critical" value={m.criticalIncidents} hint="incidents open" tone={m.criticalIncidents ? "danger" : undefined} />
          <Metric label="Transfers" value={m.pendingTransfers} hint="pending" />
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Panel flush title="Network map" description={DEMO_MODE ? "Demonstration coordinates — synthetic locations, not real shelters." : "Facility locations"}
          actions={<div className="hidden items-center gap-3 text-[0.7rem] text-muted-foreground sm:flex"><Legend color="bg-ok" label="Operational" /><Legend color="bg-warn" label="Limited / full" /><Legend color="bg-danger" label="Closed" /><span>Number = places available</span></div>}>
          <div className="relative h-[420px] overflow-hidden rounded-b-xl">
            <Suspense fallback={<Skeleton className="h-full w-full rounded-none" />}>
              <NetworkMap facilities={facilities} transfers={active} shortages={shortages} incidents={openIncidents} selectedId={selectedId} onSelect={setSelectedId} />
            </Suspense>
            {selected && (
              <aside className="glass-float hm-rise absolute inset-x-3 bottom-3 z-[500] rounded-xl p-4 sm:inset-x-auto sm:right-3 sm:top-3 sm:bottom-auto sm:w-80" aria-label={`${selected.name} details`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{selected.name}</p>
                    <p className="text-xs text-muted-foreground"><Mono>{selected.facilityId}</Mono> · {FACILITY_TYPE_LABEL[selected.facilityType]}</p>
                  </div>
                  <button type="button" onClick={() => setSelectedId(null)} aria-label="Close facility panel" className="rounded p-1 text-muted-foreground hover:bg-accent"><X className="size-4" /></button>
                </div>
                <div className="mt-3 flex items-center gap-2"><StatusBadge value={selected.operationalStatus} />{!selected.acceptingPlacements && <StatusBadge value="x" tone="muted" label="Not accepting placements" />}</div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  {[["Available", availableBeds(selected.capacity)], ["Occupied", selected.capacity.occupied], ["Total", selected.capacity.total]].map(([l, v]) => (
                    <div key={l} className="rounded-md bg-muted px-2 py-1.5"><p className="text-lg font-semibold tnum">{v}</p><p className="text-[0.65rem] text-muted-foreground">{l}</p></div>
                  ))}
                </div>
                <CapacityBar {...selected.capacity} className="mt-3" />
                <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
                  <li>{shortages[selected.facilityId] ?? 0} open shortages · {openIncidents[selected.facilityId] ?? 0} open incidents</li>
                  <li>{utilities.filter((u) => u.facilityId === selected.facilityId && (u.status === "UNAVAILABLE" || u.status === "LIMITED")).length} utilities limited or down</li>
                  <li>Capacity reported {timeAgo(selected.lastReportedAt)}</li>
                </ul>
                <Button asChild size="sm" className="mt-3 w-full"><Link to="/facilities/$facilityId" params={{ facilityId: selected.facilityId }}>Open facility workspace</Link></Button>
              </aside>
            )}
          </div>
        </Panel>

        <Panel flush title="Priority actions" description="Derived from current records" variant="glass">
          {dash.priorityActions.length === 0 ? <EmptyState title="Nothing needs attention" description="No capacity, shortage, incident or transfer is past its limits." /> : (
            <ul className="max-h-[420px] divide-y divide-border/60 overflow-y-auto">
              {dash.priorityActions.map((a) => (
                <li key={a.id}>
                  <ActionLink action={a} className="group flex items-start gap-3 px-4 py-3 transition-colors hover:bg-accent/60">
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", a.severity === "critical" ? "bg-danger" : "bg-warn")} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{a.title}</span>
                      <span className="block text-xs text-muted-foreground">{a.detail}</span>
                    </span>
                    <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                  </ActionLink>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
        <Panel flush title="Operations feed" description="Recorded events, newest first">
          <ol className="max-h-[380px] divide-y divide-border/60 overflow-y-auto">
            {audit.slice(0, 30).map((e) => (
              <li key={e.eventId} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 px-4 py-2.5">
                <Mono className="pt-0.5">{timeAgo(e.timestamp)}</Mono>
                <span className="min-w-0"><span className="block text-sm">{e.summary}</span><Mono>{e.action}</Mono></span>
              </li>
            ))}
            {audit.length === 0 && <li><EmptyState title="No activity recorded yet" /></li>}
          </ol>
        </Panel>

        <Panel flush title="Facilities" description="Capacity by site" actions={<Button asChild size="sm" variant="ghost"><Link to="/facilities">All facilities <ArrowRight /></Link></Button>}>
          <ul className="divide-y divide-border/60">
            {facilities.map((f) => {
              const free = availableBeds(f.capacity);
              const stale = Date.now() - new Date(f.lastReportedAt).getTime() > 24 * 3_600_000;
              return (
                <li key={f.facilityId}>
                  <Link to="/facilities/$facilityId" params={{ facilityId: f.facilityId }} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-accent/60 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto]">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{f.name}</span>
                      <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground"><Mono>{f.facilityId}</Mono>{stale && <StaleNote>reported {timeAgo(f.lastReportedAt)}</StaleNote>}</span>
                    </span>
                    <span className="order-3 col-span-2 md:order-none md:col-span-1">
                      <CapacityBar {...f.capacity} />
                      <span className="mt-1 block text-xs text-muted-foreground tnum">{free} available · {f.capacity.occupied} occupied · {f.capacity.reserved} reserved · {f.capacity.outOfService} out of service</span>
                    </span>
                    <StatusBadge value={f.operationalStatus} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return <span className="inline-flex items-center gap-1.5"><span className={cn("size-2 rounded-full", color)} />{label}</span>;
}
