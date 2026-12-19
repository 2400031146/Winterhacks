import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { EmptyState, Mono, PageHeader, Panel, StatusBadge } from "@/components/common/ui";
import { TransferPanel } from "@/components/features/transfers";
import { IncidentCreateDialog } from "@/components/features/dialogs";
import { Button } from "@/components/ui/button";
import { isTransferActive } from "@/domain/workflows";
import type { Transfer } from "@/domain/types";
import { useMe } from "@/hooks/use-me";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { q } from "@/services/api/queries";

const TABS = [["/volunteer/dashboard", "My day"], ["/volunteer/tasks", "Tasks"], ["/volunteer/transfers", "History"]] as const;

/** Mobile-first workspace for field volunteers: one column, large touch targets. */
export function VolunteerWorkspace({ view }: { view: "dashboard" | "tasks" | "transfers" }) {
  const me = useMe();
  const { data: transfers } = useSuspenseQuery(q.transfers());
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const { data: staff } = useSuspenseQuery(q.staff());
  const [openId, setOpenId] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const fname = (id: string) => facilities.find((f) => f.facilityId === id)?.name ?? id;
  const active = transfers.filter((t) => isTransferActive(t.status)).sort((a, b) => a.collectionDeadline.localeCompare(b.collectionDeadline));
  const done = transfers.filter((t) => !isTransferActive(t.status));
  const toAccept = active.filter((t) => !t.volunteerAccepted);
  const next = active.find((t) => t.volunteerAccepted) ?? active[0];
  const list: Transfer[] = view === "transfers" ? done : view === "tasks" ? active : next ? [next] : [];

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader eyebrow="Field volunteer" title={view === "dashboard" ? `Hello, ${me.name.split(" ")[0]}` : view === "tasks" ? "My tasks" : "Completed transfers"}
        description={view === "dashboard" ? `${active.length} active task${active.length === 1 ? "" : "s"} · ${toAccept.length} waiting for you to accept` : undefined} />
      <nav className="mb-5 grid grid-cols-3 gap-1 rounded-lg border border-border bg-muted p-1" aria-label="Volunteer sections">
        {TABS.map(([to, label]) => <Link key={to} to={to} className={cn("rounded-md py-2 text-center text-sm", to.endsWith(view) ? "bg-card font-medium shadow-sm" : "text-muted-foreground")}>{label}</Link>)}
      </nav>

      {view === "dashboard" && <p className="eyebrow mb-2">{next ? "Next up" : ""}</p>}
      {list.length === 0 && <Panel><EmptyState title={view === "transfers" ? "No completed transfers yet" : "No tasks assigned to you"} description={view === "transfers" ? "Deliveries you finish appear here." : "A coordinator assigns pickups to you. Check back later."} /></Panel>}
      <ul className="space-y-3">
        {list.map((t) => {
          const openHere = openId === t.transferId || (view === "dashboard" && openId === null);
          return (
            <li key={t.transferId}>
              <Panel flush variant={view === "dashboard" ? "glass" : "solid"}>
                <button type="button" className="flex w-full items-center justify-between gap-3 p-4 text-left" aria-expanded={openHere} onClick={() => setOpenId(openHere ? "" : t.transferId)}>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{fname(t.sourceFacilityId)} → {fname(t.destinationFacilityId)}</span>
                    <span className="block text-xs text-muted-foreground"><Mono>{t.transferId}</Mono> · {t.items.reduce((n, i) => n + i.quantity, 0)} items · collect {timeAgo(t.collectionDeadline)}</span>
                  </span>
                  <StatusBadge value={t.status} />
                </button>
                {openHere && <div className="border-t border-border/70 p-4"><TransferPanel key={`${t.transferId}-${t.version}`} transfer={t} facilities={facilities} staff={staff} /></div>}
              </Panel>
            </li>
          );
        })}
      </ul>
      {view === "dashboard" && <div className="mt-6 grid gap-2 sm:grid-cols-2">
        <Button asChild variant="outline" className="h-12"><Link to="/volunteer/tasks">All my tasks ({active.length})</Link></Button>
        <Button variant="outline" className="h-12" onClick={() => setReporting(true)}>Report a problem on site</Button>
      </div>}
      {reporting && <IncidentCreateDialog facilities={facilities} onClose={() => setReporting(false)} />}
    </div>
  );
}
