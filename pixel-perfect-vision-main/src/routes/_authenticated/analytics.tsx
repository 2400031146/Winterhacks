import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState, Metric, PageHeader, Panel, Select } from "@/components/common/ui";
import { CATEGORIES } from "@/domain/catalogue";
import { humanize } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { DEMO_MODE } from "@/services/api";
import { q } from "@/services/api/queries";

interface Search { days?: number; org?: string; facility?: string; category?: string }
const filtersOf = (s: Search) => ({ days: [7, 14, 30].includes(s.days ?? 0) ? (s.days as number) : 7, organizationId: s.org ?? null, facilityId: s.facility ?? null, category: s.category ?? null });

export const Route = createFileRoute("/_authenticated/analytics")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = {};
    const days = Number(s["days"]);
    if (Number.isFinite(days) && days > 0) out.days = days;
    for (const k of ["org", "facility", "category"] as const) {
      const v = s[k];
      if (typeof v === "string" && v) out[k] = v;
    }
    return out;
  },
  loaderDeps: ({ search }) => ({ days: search.days, org: search.org, facility: search.facility, category: search.category }),
  head: () => pageHead("Analytics", "Capacity, shortages, fulfillment, transfers, incidents and facility status computed from recorded operations."),
  loader: ({ context: { queryClient: c }, deps }) => Promise.all([c.ensureQueryData(q.analytics(filtersOf(deps as Search))), c.ensureQueryData(q.facilities()), c.ensureQueryData(q.organizations())]),
  component: AnalyticsPage,
});

const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tip = { contentStyle: { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12, color: "var(--foreground)" }, cursor: { fill: "var(--muted)" } } as const;

function Chart({ title, description, empty, children }: { title: string; description: string; empty: boolean; children: ReactNode }) {
  return (
    <Panel title={title} description={description}>
      {empty ? <EmptyState title="No records in this range" description="This chart fills in as operations are recorded." /> : <div className="h-64 w-full">{children}</div>}
    </Panel>
  );
}

function AnalyticsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const f = filtersOf(search);
  const { data: a } = useSuspenseQuery(q.analytics(f));
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const { data: orgs } = useSuspenseQuery(q.organizations());
  const set = (patch: Search) => void navigate({ to: ".", search: (p) => ({ ...p, ...patch }), replace: true });
  const label = <T extends { status: string }>(rows: T[]) => rows.map((r) => ({ ...r, status: humanize(r.status) }));
  const short = (d: string) => d.slice(5);
  const hoTotal = a.handoffs.acknowledged + a.handoffs.pending;
  const utilWorking = a.utilityAvailability.find((u) => u.status === "OPERATIONAL")?.count ?? 0;
  const utilTotal = a.utilityAvailability.reduce((n, u) => n + u.count, 0);

  return (
    <>
      <PageHeader eyebrow="Insight" title="Network analytics" description={`${a.basis}${DEMO_MODE ? " Source: the labelled demonstration dataset plus anything you have recorded in this browser." : ""}`} />
      <div className="mb-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Select value={String(f.days)} onChange={(e) => set({ days: Number(e.target.value) })} aria-label="Date range"><option value="7">Last 7 days</option><option value="14">Last 14 days</option><option value="30">Last 30 days</option></Select>
        <Select value={search.org ?? ""} onChange={(e) => set({ org: e.target.value, facility: "" })} aria-label="Organization"><option value="">All organizations</option>{orgs.map((o) => <option key={o.organizationId} value={o.organizationId}>{o.name}</option>)}</Select>
        <Select value={search.facility ?? ""} onChange={(e) => set({ facility: e.target.value })} aria-label="Facility"><option value="">All facilities</option>{facilities.filter((x) => !search.org || x.organizationId === search.org).map((x) => <option key={x.facilityId} value={x.facilityId}>{x.name}</option>)}</Select>
        <Select value={search.category ?? ""} onChange={(e) => set({ category: e.target.value })} aria-label="Resource category"><option value="">All resource categories</option>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.short}</option>)}</Select>
      </div>

      <section className="glass mb-5 grid grid-cols-2 gap-x-4 gap-y-5 rounded-xl p-4 md:grid-cols-3 xl:grid-cols-6">
        <Metric label="Operational" value={a.totals.operational} unit={`/ ${a.totals.facilities}`} hint="facilities" />
        <Metric label="Unmet need" value={a.totals.unmetQuantity} hint="units outstanding" tone={a.totals.unmetQuantity ? "warn" : undefined} />
        <Metric label="Transfers received" value={a.totals.receivedTransfers} hint={`in ${f.days} days`} />
        <Metric label="Incidents resolved" value={a.totals.resolvedIncidents} hint={`in ${f.days} days`} />
        <Metric label="Utilities working" value={utilWorking} unit={`/ ${utilTotal}`} hint="verified, not stale" />
        <Metric label="Handoffs acknowledged" value={a.handoffs.acknowledged} unit={`/ ${hoTotal}`} tone={a.handoffs.pending ? "warn" : undefined} />
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Chart title="Capacity over time" description="Occupied and available places at the end of each day" empty={a.capacityOverTime.every((d) => d.occupied + d.available === 0)}>
          <ResponsiveContainer><AreaChart data={a.capacityOverTime} margin={{ left: -18, right: 8, top: 8 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="day" tickFormatter={short} {...axis} /><YAxis allowDecimals={false} {...axis} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} />
            <Area type="monotone" dataKey="occupied" name="Occupied" stackId="1" stroke="var(--chart-2)" fill="var(--chart-2)" fillOpacity={0.35} />
            <Area type="monotone" dataKey="available" name="Available" stackId="1" stroke="var(--chart-1)" fill="var(--chart-1)" fillOpacity={0.25} />
          </AreaChart></ResponsiveContainer>
        </Chart>
        <Chart title="Resource shortages" description="Units still needed by open requirements, per category" empty={a.shortagesByCategory.length === 0}>
          <ResponsiveContainer><BarChart data={a.shortagesByCategory} margin={{ left: -18, right: 8, top: 8 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="category" {...axis} interval={0} /><YAxis allowDecimals={false} {...axis} /><Tooltip {...tip} />
            <Bar dataKey="remaining" name="Units needed" fill="var(--chart-3)" radius={[4, 4, 0, 0]} />
          </BarChart></ResponsiveContainer>
        </Chart>
        <Chart title="Requirement fulfillment" description="Requirements by current status" empty={a.fulfillment.length === 0}>
          <ResponsiveContainer><BarChart data={label(a.fulfillment)} layout="vertical" margin={{ left: 24, right: 12, top: 8 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" horizontal={false} /><XAxis type="number" allowDecimals={false} {...axis} /><YAxis type="category" dataKey="status" width={110} {...axis} /><Tooltip {...tip} />
            <Bar dataKey="count" name="Requirements" fill="var(--chart-1)" radius={[0, 4, 4, 0]} />
          </BarChart></ResponsiveContainer>
        </Chart>
        <Chart title="Transfer completion" description={`Transfers created in the last ${f.days} days, by status`} empty={a.transferCompletion.length === 0}>
          <ResponsiveContainer><BarChart data={label(a.transferCompletion)} layout="vertical" margin={{ left: 24, right: 12, top: 8 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" horizontal={false} /><XAxis type="number" allowDecimals={false} {...axis} /><YAxis type="category" dataKey="status" width={110} {...axis} /><Tooltip {...tip} />
            <Bar dataKey="count" name="Transfers" fill="var(--chart-5)" radius={[0, 4, 4, 0]} />
          </BarChart></ResponsiveContainer>
        </Chart>
        <Chart title="Incident resolution duration" description="Average hours from report to resolution, per category" empty={a.incidentResolution.length === 0}>
          <ResponsiveContainer><BarChart data={a.incidentResolution} margin={{ left: -18, right: 8, top: 8 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="category" {...axis} interval={0} /><YAxis {...axis} unit="h" /><Tooltip {...tip} />
            <Bar dataKey="hours" name="Average hours" fill="var(--chart-4)" radius={[4, 4, 0, 0]} />
          </BarChart></ResponsiveContainer>
        </Chart>
        <Chart title="Facility status trends" description="Facilities in each status at the end of each day" empty={a.statusTrend.every((d) => d.OPERATIONAL + d.LIMITED + d.FULL + d.TEMPORARILY_CLOSED + d.UNDER_MAINTENANCE === 0)}>
          <ResponsiveContainer><AreaChart data={a.statusTrend} margin={{ left: -18, right: 8, top: 8 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="day" tickFormatter={short} {...axis} /><YAxis allowDecimals={false} {...axis} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} />
            <Area type="stepAfter" dataKey="OPERATIONAL" name="Operational" stackId="1" stroke="var(--chart-2)" fill="var(--chart-2)" fillOpacity={0.4} />
            <Area type="stepAfter" dataKey="FULL" name="Full" stackId="1" stroke="var(--chart-3)" fill="var(--chart-3)" fillOpacity={0.4} />
            <Area type="stepAfter" dataKey="LIMITED" name="Limited" stackId="1" stroke="var(--chart-5)" fill="var(--chart-5)" fillOpacity={0.4} />
            <Area type="stepAfter" dataKey="UNDER_MAINTENANCE" name="Under maintenance" stackId="1" stroke="var(--chart-4)" fill="var(--chart-4)" fillOpacity={0.3} />
            <Area type="stepAfter" dataKey="TEMPORARILY_CLOSED" name="Closed" stackId="1" stroke="var(--chart-4)" fill="var(--chart-4)" fillOpacity={0.6} />
          </AreaChart></ResponsiveContainer>
        </Chart>
      </div>
    </>
  );
}
