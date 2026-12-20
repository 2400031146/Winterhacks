import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Metric, Mono, PageHeader, Panel, StatusBadge } from "@/components/common/ui";
import { UtilityReportDialog } from "@/components/features/dialogs";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { UTILITY_LABEL, UTILITY_TYPES, type UtilityState, type UtilityType } from "@/domain/types";
import { useCan } from "@/hooks/use-me";
import { fmtDateTime, humanize, timeAgo } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";
import { q } from "@/services/api/queries";

export const Route = createFileRoute("/_authenticated/utilities")({
  head: () => pageHead("Utilities", "Manually reported status of water, power, sanitation and safety systems at each facility."),
  loader: ({ context: { queryClient: c } }) => Promise.all([c.ensureQueryData(q.utilities()), c.ensureQueryData(q.facilities()), c.ensureQueryData(q.incidents())]),
  component: Utilities,
});

const CELL: Record<UtilityState["status"], string> = {
  OPERATIONAL: "border-ok/40 bg-ok/15 text-ok", LIMITED: "border-warn/45 bg-warn/15 text-warn", UNAVAILABLE: "border-danger/50 bg-danger/20 text-danger",
  UNDER_INSPECTION: "border-info/40 bg-info/15 text-info", UNKNOWN: "border-dashed border-border bg-transparent text-muted-foreground",
};
const SHORT: Record<UtilityState["status"], string> = { OPERATIONAL: "OK", LIMITED: "Limited", UNAVAILABLE: "Down", UNDER_INSPECTION: "Inspect", UNKNOWN: "?" };

function Utilities() {
  const { data: states } = useSuspenseQuery(q.utilities());
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const { data: incidents } = useSuspenseQuery(q.incidents());
  const canViewStaff = useCan("staff.view");
  const staff = useQuery({ ...q.staff(), enabled: canViewStaff }).data ?? [];
  const canReport = useCan("utility.report");
  const [dialog, setDialog] = useState<{ facilityId: string; utilityType: UtilityType } | null>(null);
  const get = (f: string, u: UtilityType) => states.find((s) => s.facilityId === f && s.utilityType === u);
  const attention = states.filter((s) => s.status === "UNAVAILABLE" || s.status === "LIMITED" || s.status === "UNDER_INSPECTION");
  const unknown = states.filter((s) => s.status === "UNKNOWN");
  const stale = states.filter((s) => s.stale && s.status !== "UNKNOWN");
  const fname = (id: string) => facilities.find((f) => f.facilityId === id)?.name ?? id;
  const who = (id: string | null) => staff.find((s) => s.userId === id)?.name ?? id ?? "—";

  return (
    <>
      <PageHeader eyebrow="Operations" title="Utilities" description="Status as last verified in person by staff. These are manual reports — HavenMesh is not connected to sensors."
        actions={canReport && facilities[0] && <Button size="sm" onClick={() => setDialog({ facilityId: facilities[0]?.facilityId ?? "", utilityType: "DRINKING_WATER" })}><Plus /> Report status</Button>} />
      <section className="glass mb-5 grid grid-cols-2 gap-4 rounded-xl p-4 sm:grid-cols-4">
        <Metric label="Verified working" value={states.filter((s) => s.status === "OPERATIONAL" && !s.stale).length} unit={`/ ${states.length}`} tone="ok" />
        <Metric label="Limited or down" value={attention.length} tone={attention.length ? "danger" : undefined} />
        <Metric label="Stale reports" value={stale.length} hint="older than the limit" tone={stale.length ? "warn" : undefined} />
        <Metric label="Never reported" value={unknown.length} hint="shown as unknown" tone={unknown.length ? "warn" : undefined} />
      </section>

      <Panel flush title="Status matrix" description="Select a cell to record what you verified. Dashed = no report; amber dot = report is stale.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-xs">
            <thead><tr className="border-b border-border"><th scope="col" className="eyebrow px-4 py-2.5 text-left font-normal">Facility</th>{UTILITY_TYPES.map((u) => <th key={u} scope="col" className="eyebrow px-1 py-2.5 text-center font-normal">{UTILITY_LABEL[u].replace(" systems", "").replace("Communication ", "").replace(" facilities", "")}</th>)}</tr></thead>
            <tbody>
              {facilities.map((f) => (
                <tr key={f.facilityId} className="border-b border-border/60 last:border-0">
                  <th scope="row" className="px-4 py-2 text-left font-medium"><Link to="/facilities/$facilityId" params={{ facilityId: f.facilityId }} search={{ tab: "utilities" }} className="hover:underline">{f.name}</Link></th>
                  {UTILITY_TYPES.map((u) => {
                    const s = get(f.facilityId, u);
                    const st = s?.status ?? "UNKNOWN";
                    return (
                      <td key={u} className="p-1 text-center">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button type="button" disabled={!canReport} onClick={() => setDialog({ facilityId: f.facilityId, utilityType: u })} aria-label={`${UTILITY_LABEL[u]} at ${f.name}: ${humanize(st)}${s?.stale ? ", stale" : ""}`}
                              className={cn("relative h-8 w-full min-w-14 rounded-md border text-[0.68rem] font-medium transition-transform enabled:hover:scale-[1.04]", CELL[st])}>
                              {SHORT[st]}{s?.stale && st !== "UNKNOWN" && <span className="absolute right-1 top-1 size-1.5 rounded-full bg-warn" />}
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>{humanize(st)} · {s?.verifiedAt ? `verified ${timeAgo(s.verifiedAt)} by ${who(s.reportedBy)}` : "never reported"}</TooltipContent>
                        </Tooltip>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel flush title="Needs attention" className="mt-5">
        <ul className="divide-y divide-border/60">
          {attention.map((s) => (
            <li key={s.facilityId + s.utilityType} className="grid gap-x-4 gap-y-1 px-4 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto]">
              <span><span className="font-medium">{UTILITY_LABEL[s.utilityType]}</span> · {fname(s.facilityId)}<span className="block text-xs text-muted-foreground">{s.notes || "No notes"} · reported by {who(s.reportedBy)}</span></span>
              <span className="flex flex-wrap items-center gap-2"><StatusBadge value={s.status} /><Mono>{fmtDateTime(s.verifiedAt)}</Mono>{s.incidentId && <Link to="/incidents" className="mono-ref text-primary hover:underline">{s.incidentId}</Link>}</span>
            </li>
          ))}
          {attention.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted-foreground">No utility is reported as limited, unavailable or under inspection.</li>}
        </ul>
      </Panel>
      {dialog && <UtilityReportDialog facilities={facilities} incidents={incidents} initial={dialog} onClose={() => setDialog(null)} />}
    </>
  );
}
