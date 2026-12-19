import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Download, GitBranch, RefreshCw, ShieldCheck, X } from "lucide-react";
import { useMemo, useState } from "react";
import { EmptyState, ErrorPanel, Mono, PageHeader, Panel, Select, Spinner, StatusBadge, useAction } from "@/components/common/ui";
import { ConfirmDialog } from "@/components/features/dialogs";
import { Button } from "@/components/ui/button";
import { CATEGORIES, categoryName } from "@/domain/catalogue";
import { PRIORITIES, type AllocationMatch, type AllocationPlan } from "@/domain/types";
import { downloadText, fmtDateTime, humanize } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";
import { api, newIdempotencyKey } from "@/services/api";
import { q } from "@/services/api/queries";

export const Route = createFileRoute("/_authenticated/allocations")({
  head: () => pageHead("Allocation workbench", "Generate, inspect and commit explainable resource allocation plans."),
  loader: ({ context: { queryClient: c } }) => Promise.all([c.ensureQueryData(q.lots()), c.ensureQueryData(q.requirements()), c.ensureQueryData(q.facilities()), c.ensureQueryData(q.allocations())]),
  component: Workbench,
});

function Workbench() {
  const { data: lots } = useSuspenseQuery(q.lots());
  const { data: reqs } = useSuspenseQuery(q.requirements());
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const { data: history } = useSuspenseQuery(q.allocations());
  const [plan, setPlan] = useState<AllocationPlan | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [category, setCategory] = useState("");
  const [urgency, setUrgency] = useState("");
  const [confirm, setConfirm] = useState(false);
  const fname = (id: string) => facilities.find((f) => f.facilityId === id)?.name ?? id;

  const preview = useAction(() => api.previewAllocation(), {
    silentError: true,
    onDone: (p) => { setPlan(p); setExcluded(new Set()); setSelectedId(p.matches[0]?.matchId ?? null); commit.reset(); },
  });
  const included = plan?.matches.filter((m) => !excluded.has(m.matchId)) ?? [];
  const commit = useAction(() => api.commitAllocation({ planId: plan?.planId ?? "", matches: included, idempotencyKey: newIdempotencyKey() }), {
    success: (a) => `${a.allocationId} committed: ${a.transferIds.length} transfer${a.transferIds.length === 1 ? "" : "s"} reserved.`,
    silentError: true,
    onDone: () => { setConfirm(false); setPlan(null); setSelectedId(null); },
  });

  const openReqs = reqs.filter((r) => (r.status === "OPEN" || r.status === "PARTIALLY_FULFILLED") && (!category || r.category === category) && (!urgency || r.priority === urgency))
    .sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority));
  const stock = useMemo(() => {
    const m = new Map<string, { name: string; unit: string; available: number; lots: number }>();
    for (const l of lots) {
      if (category && l.category !== category) continue;
      if (l.availableQuantity <= 0) continue;
      const cur = m.get(l.resourceId) ?? { name: l.resourceName, unit: l.unit, available: 0, lots: 0 };
      m.set(l.resourceId, { ...cur, available: cur.available + l.availableQuantity, lots: cur.lots + 1 });
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [lots, category]);
  const visible = (plan?.matches ?? []).filter((m) => (!urgency || m.priority === urgency) && (!category || reqs.find((r) => r.requirementId === m.requirementId)?.category === category));
  const selected = plan?.matches.find((m) => m.matchId === selectedId) ?? null;

  const exportSummary = () => {
    if (!plan) return;
    const lines = [
      `HavenMesh allocation plan ${plan.planId}`, `Generated ${plan.generatedAt}`, `Algorithm: ${plan.algorithm}`, "",
      "MATCHES", ...plan.matches.map((m) => `${excluded.has(m.matchId) ? "[excluded] " : ""}${m.quantity} ${m.unit} ${m.resourceName}: ${fname(m.sourceFacilityId)} (${m.lotId}) -> ${fname(m.destinationFacilityId)} (${m.requirementId}) | score ${m.score} | ${m.reasons.join(" ")}`), "",
      "UNMET", ...plan.unmet.map((u) => `${u.requirementId}: ${u.remaining} remaining — ${u.reason}`), "",
      "REJECTED BY HARD CONSTRAINTS", ...plan.rejections.map((r) => `${r.requirementId} x ${r.lotId}: ${r.code} — ${r.reason}`),
    ];
    downloadText(`${plan.planId}.txt`, lines.join("\n"));
  };

  return (
    <>
      <PageHeader eyebrow="Allocation workbench" title="Match stock to need"
        description="The server filters by hard constraints, ranks what remains, and proposes a plan. Nothing is reserved until you commit it."
        actions={<>
          <Button size="sm" variant={plan ? "outline" : "default"} disabled={preview.isPending} onClick={() => preview.mutate(undefined)}>{preview.isPending ? <Spinner /> : plan ? <RefreshCw /> : <GitBranch />} {plan ? "Regenerate plan" : "Generate plan"}</Button>
          <Button size="sm" variant="outline" disabled={!plan} onClick={exportSummary}><Download /> Export summary</Button>
          <Button size="sm" disabled={!plan || included.length === 0} onClick={() => setConfirm(true)}><Check /> Commit plan</Button>
        </>} />
      {preview.error && <ErrorPanel error={preview.error} className="mb-5" onRetry={() => preview.mutate(undefined)} />}
      {commit.error && <ErrorPanel error={commit.error} className="mb-5" onRetry={() => { commit.reset(); preview.mutate(undefined); }} />}

      <div className="grid items-start gap-5 lg:grid-cols-[15rem_minmax(0,1fr)] min-[1440px]:grid-cols-[16rem_minmax(0,1fr)_19rem]">
        <div className="space-y-5 lg:row-span-2 min-[1440px]:row-span-1">
          <Panel title="Filters">
            <div className="space-y-3">
              <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Resource category"><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.short}</option>)}</Select>
              <Select value={urgency} onChange={(e) => setUrgency(e.target.value)} aria-label="Urgency"><option value="">Any urgency</option>{PRIORITIES.map((p) => <option key={p} value={p}>{humanize(p)}</option>)}</Select>
            </div>
          </Panel>
          <Panel flush title="Active requirements" description={`${openReqs.length} open`}>
            <ul className="max-h-64 divide-y divide-border/60 overflow-y-auto">
              {openReqs.map((r) => {
                const matched = plan?.matches.filter((m) => m.requirementId === r.requirementId && !excluded.has(m.matchId)).reduce((n, m) => n + m.quantity, 0) ?? 0;
                return (
                  <li key={r.requirementId} className="px-3 py-2 text-xs">
                    <span className="flex items-center justify-between gap-2"><span className="truncate font-medium">{r.remainingQuantity} {r.unit} · {r.resourceName}</span><StatusBadge value={r.priority} /></span>
                    <span className="text-muted-foreground">{fname(r.facilityId)}{plan && ` · ${matched} matched`}{r.pledgedQuantity > 0 && ` · ${r.pledgedQuantity} already on the way`}</span>
                  </li>
                );
              })}
              {openReqs.length === 0 && <li className="px-3 py-6 text-center text-xs text-muted-foreground">No open requirements.</li>}
            </ul>
          </Panel>
          <Panel flush title="Available inventory" description="Unreserved, by resource">
            <ul className="max-h-64 divide-y divide-border/60 overflow-y-auto">
              {stock.map((s) => <li key={s.name} className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs"><span className="truncate">{s.name}</span><span className="shrink-0 text-muted-foreground tnum">{s.available} {s.unit} · {s.lots} lot{s.lots === 1 ? "" : "s"}</span></li>)}
            </ul>
          </Panel>
        </div>

        <div className="min-w-0">
          <Panel flush variant="glass" title={plan ? <>Plan <Mono>{plan.planId}</Mono></> : "Allocation plan"} description={plan ? `${plan.algorithm} · generated ${fmtDateTime(plan.generatedAt)}` : "Preview only — generating a plan changes nothing."}>
            {!plan ? (
              <EmptyState icon={<GitBranch className="size-5" />} title="No plan yet" description="Generate a plan to see which stock can meet which requirement, and why."
                action={<Button size="sm" disabled={preview.isPending} onClick={() => preview.mutate(undefined)}>{preview.isPending && <Spinner />} Generate plan</Button>} />
            ) : visible.length === 0 ? (
              <EmptyState title="No feasible matches" description="No stock passed the hard constraints for the open requirements in view." />
            ) : <FlowGraph matches={visible} excluded={excluded} selectedId={selectedId} onSelect={setSelectedId} name={fname} />}
          </Panel>

        </div>

        <Panel title="Selected match" className="lg:col-start-2 min-[1440px]:col-start-auto min-[1440px]:sticky min-[1440px]:top-20 min-[1440px]:self-start">
          {!selected ? <p className="text-sm text-muted-foreground">{plan ? "Select a connection in the plan to inspect it." : "Generate a plan, then select a connection to see why it was proposed."}</p> : (
            <MatchDetail m={selected} name={fname} excluded={excluded.has(selected.matchId)} category={categoryName(reqs.find((r) => r.requirementId === selected.requirementId)?.category ?? "")}
              onToggle={() => setExcluded((p) => { const n = new Set(p); if (n.has(selected.matchId)) n.delete(selected.matchId); else n.add(selected.matchId); return n; })} />
          )}
          <p className="mt-5 flex items-start gap-2 border-t border-border pt-4 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" />Commit rechecks stock and versions, then reserves everything in one all-or-nothing step. If anything changed, the commit is rejected and you regenerate.</p>
        </Panel>
      </div>

      <div className="mt-5 space-y-5">
          {plan && (
            <div className="grid gap-5 lg:grid-cols-2">
              <Panel flush title="Still unmet after this plan">
                <ul className="divide-y divide-border/60">
                  {plan.unmet.map((u) => { const r = reqs.find((x) => x.requirementId === u.requirementId); return (
                    <li key={u.requirementId} className="px-4 py-2.5 text-sm"><span className="font-medium">{u.remaining} {r?.unit} · {r?.resourceName}</span> <Mono>{u.requirementId}</Mono><span className="block text-xs text-muted-foreground">{u.reason}</span></li>); })}
                  {plan.unmet.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Every open requirement is covered.</li>}
                </ul>
              </Panel>
              <Panel flush title="Rejected by hard constraints" description="Incompatible stock is excluded, not scored lower.">
                <ul className="max-h-72 divide-y divide-border/60 overflow-y-auto">
                  {plan.rejections.map((r, i) => <li key={i} className="px-4 py-2 text-xs"><span className="flex flex-wrap items-center gap-2"><Mono>{r.lotId} ✕ {r.requirementId}</Mono><StatusBadge value="x" tone="muted" label={humanize(r.code)} /></span><span className="text-muted-foreground">{r.reason}</span></li>)}
                  {plan.rejections.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Nothing was rejected.</li>}
                </ul>
              </Panel>
            </div>
          )}

          <Panel flush title="Committed allocations">
            {history.length === 0 ? <EmptyState title="No allocations committed yet" /> : (
              <ul className="divide-y divide-border/60">
                {history.map((a) => <li key={a.allocationId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"><span><Mono className="text-foreground">{a.allocationId}</Mono> · {a.matches.length} matches · {a.matches.reduce((n, m) => n + m.quantity, 0)} units</span><span className="flex items-center gap-3"><Mono>{fmtDateTime(a.createdAt)}</Mono><Link to="/transfers" className="text-xs text-primary hover:underline">{a.transferIds.join(", ")}</Link></span></li>)}
              </ul>
            )}
          </Panel>
      </div>

      <ConfirmDialog open={confirm} pending={commit.isPending} title={`Commit ${included.length} match${included.length === 1 ? "" : "es"}?`}
        description={`This reserves ${included.reduce((n, m) => n + m.quantity, 0)} units and creates transfers for pickup. ${excluded.size ? `${excluded.size} excluded match${excluded.size === 1 ? " is" : "es are"} left out. ` : ""}You are approving this allocation.`}
        confirmLabel="Approve and commit" onCancel={() => setConfirm(false)} onConfirm={() => commit.mutate(undefined)} />
    </>
  );
}

function MatchDetail({ m, name, excluded, category, onToggle }: { m: AllocationMatch; name: (id: string) => string; excluded: boolean; category: string; onToggle: () => void }) {
  const factors: [string, number][] = [["Urgency", m.factors.urgency], ["Proximity", m.factors.proximity], ["Expiry pressure", m.factors.expiry], ["Coverage", m.factors.coverage]];
  return (
    <div className="space-y-4 text-sm">
      <div>
        <p className="text-base font-semibold">{m.quantity} {m.unit} · {m.resourceName}</p>
        <p className="text-xs text-muted-foreground">{category} · <Mono>{m.matchId}</Mono></p>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5">
        <dt className="text-muted-foreground">From</dt><dd>{name(m.sourceFacilityId)} <Mono>{m.lotId}</Mono></dd>
        <dt className="text-muted-foreground">To</dt><dd>{name(m.destinationFacilityId)} <Mono>{m.requirementId}</Mono></dd>
        <dt className="text-muted-foreground">Available</dt><dd className="tnum">{m.availableQuantity} {m.unit} in lot</dd>
        <dt className="text-muted-foreground">Requested</dt><dd className="tnum">{m.requestedQuantity} {m.unit} outstanding</dd>
        <dt className="text-muted-foreground">Feasibility</dt><dd><StatusBadge value="x" tone="ok" label={`Feasible · ${m.distanceKm} km`} /></dd>
        <dt className="text-muted-foreground">Priority</dt><dd><StatusBadge value={m.priority} /></dd>
      </dl>
      <div>
        <p className="eyebrow mb-2">Why this match passed</p>
        <ul className="space-y-1 text-xs">{m.reasons.map((r) => <li key={r} className="flex gap-2"><Check className="mt-0.5 size-3 shrink-0 text-ok" />{r}</li>)}</ul>
      </div>
      <div>
        <p className="eyebrow mb-2">Ranking score <span className="text-foreground">{m.score.toFixed(3)}</span></p>
        <ul className="space-y-1.5">{factors.map(([l, v]) => <li key={l} className="grid grid-cols-[6.5rem_minmax(0,1fr)_2rem] items-center gap-2 text-xs"><span className="text-muted-foreground">{l}</span><span className="h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full bg-primary" style={{ width: `${v * 100}%` }} /></span><span className="text-right tnum">{v.toFixed(2)}</span></li>)}</ul>
      </div>
      <Button size="sm" variant={excluded ? "default" : "outline"} className="w-full" onClick={onToggle}>{excluded ? <><Check /> Include in commit</> : <><X /> Exclude from commit</>}</Button>
    </div>
  );
}

/** Source facilities on the left, destinations on the right, one connection per proposed match. */
function FlowGraph({ matches, excluded, selectedId, onSelect, name }: { matches: AllocationMatch[]; excluded: Set<string>; selectedId: string | null; onSelect: (id: string) => void; name: (id: string) => string }) {
  const W = 640, NODE_W = 178, PORT = 26, PAD = 14, GAP = 18;
  const layout = (key: (m: AllocationMatch) => string) => {
    const ids = [...new Set(matches.map(key))];
    let y = 16;
    return ids.map((id) => {
      const ms = matches.filter((m) => key(m) === id);
      const h = PAD * 2 + 18 + ms.length * PORT;
      const node = { id, y, h, ports: new Map(ms.map((m, i) => [m.matchId, y + PAD + 30 + i * PORT])) };
      y += h + GAP;
      return node;
    });
  };
  const sources = layout((m) => m.sourceFacilityId);
  const dests = layout((m) => m.destinationFacilityId);
  const H = Math.max(...[...sources, ...dests].map((n) => n.y + n.h)) + 16;
  const maxQ = Math.max(...matches.map((m) => m.quantity));
  const x1 = NODE_W + 8, x2 = W - NODE_W - 8;
  return (
    <div className="overflow-x-auto p-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto w-full min-w-[520px] max-w-[820px]" role="group" aria-label="Proposed allocation connections">
        <text x={8} y={10} className="fill-muted-foreground font-mono text-[9px] uppercase tracking-widest">Source facilities</text>
        <text x={W - 8} y={10} textAnchor="end" className="fill-muted-foreground font-mono text-[9px] uppercase tracking-widest">Destination facilities</text>
        {matches.map((m) => {
          const y1 = sources.find((n) => n.id === m.sourceFacilityId)?.ports.get(m.matchId) ?? 0;
          const y2 = dests.find((n) => n.id === m.destinationFacilityId)?.ports.get(m.matchId) ?? 0;
          const d = `M${x1},${y1} C${x1 + 90},${y1} ${x2 - 90},${y2} ${x2},${y2}`;
          const sel = m.matchId === selectedId, off = excluded.has(m.matchId);
          const w = 1.5 + (m.quantity / maxQ) * 4.5;
          const stroke = off ? "var(--muted-foreground)" : m.priority === "CRITICAL" ? "var(--danger)" : m.priority === "HIGH" ? "var(--warn)" : "var(--emerald)";
          const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
          return (
            <g key={m.matchId} role="button" tabIndex={0} aria-label={`${m.quantity} ${m.unit} ${m.resourceName} from ${name(m.sourceFacilityId)} to ${name(m.destinationFacilityId)}`} aria-pressed={sel}
              onClick={() => onSelect(m.matchId)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(m.matchId); } }} className="cursor-pointer outline-hidden [&:focus-visible_rect]:stroke-[var(--ring)]">
              <path d={d} fill="none" stroke="transparent" strokeWidth={18} />
              <path d={d} fill="none" stroke={stroke} strokeWidth={w} strokeOpacity={off ? 0.25 : sel ? 0.95 : 0.4} strokeLinecap="round" />
              {!off && <path d={d} fill="none" stroke={stroke} strokeWidth={Math.max(1.2, w / 2.4)} strokeLinecap="round" className="hm-flow" strokeOpacity={sel ? 1 : 0.7} />}
              <rect x={mx - 58} y={my - 10} width={116} height={20} rx={10} fill="var(--card)" stroke={sel ? "var(--primary)" : "var(--border)"} strokeWidth={sel ? 1.5 : 1} />
              <text x={mx} y={my + 3.5} textAnchor="middle" className={cn("text-[10px]", off ? "fill-muted-foreground line-through" : "fill-foreground")}>{m.quantity} {m.unit} · {m.resourceName.length > 14 ? `${m.resourceName.slice(0, 13)}…` : m.resourceName}</text>
            </g>
          );
        })}
        {[{ nodes: sources, x: 8 }, { nodes: dests, x: W - NODE_W - 8 }].map(({ nodes, x }) => nodes.map((n) => (
          <g key={`${x}-${n.id}`}>
            <rect x={x} y={n.y} width={NODE_W} height={n.h} rx={10} fill="var(--glass-3)" stroke="var(--glass-border)" />
            <text x={x + 12} y={n.y + 19} className="fill-foreground text-[11px] font-semibold">{name(n.id).length > 26 ? `${name(n.id).slice(0, 25)}…` : name(n.id)}</text>
            <text x={x + 12} y={n.y + 32} className="fill-muted-foreground font-mono text-[9px]">{n.id}</text>
            {[...n.ports.values()].map((py) => <circle key={py} cx={x === 8 ? x + NODE_W : x} cy={py} r={3.5} fill="var(--card)" stroke="var(--primary)" strokeWidth={1.5} />)}
          </g>
        )))}
      </svg>
    </div>
  );
}
