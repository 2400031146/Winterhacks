import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Settings2, X } from "lucide-react";
import { useState } from "react";
import { EmptyState, ErrorPanel, Field, Metric, PageHeader, Panel, Spinner, StaleNote, StatusBadge, TextInput, useAction } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CATALOGUE, CATEGORIES, categoryName } from "@/domain/catalogue";
import type { Organization } from "@/domain/types";
import { useCan, useMe } from "@/hooks/use-me";
import { pageHead } from "@/lib/head";
import { cn } from "@/lib/utils";
import { api } from "@/services/api";
import { q } from "@/services/api/queries";

export const Route = createFileRoute("/_authenticated/winter-readiness")({
  head: () => pageHead("Winter readiness", "Each shelter's stock against its organization's own winter minimums, with utilities and open issues."),
  loader: ({ context: { queryClient: c } }) => Promise.all([c.ensureQueryData(q.readiness()), c.ensureQueryData(q.organizations()), c.ensureQueryData(q.lots())]),
  component: Winter,
});

const GROUPS: [string, string[]][] = [["Bedding", ["bedding"]], ["Winter clothing", ["clothing", "winter"]], ["Food and water", ["food"]], ["Lighting and emergency", ["lighting", "maintenance"]]];

function Winter() {
  const me = useMe();
  const { data: readiness } = useSuspenseQuery(q.readiness());
  const { data: orgs } = useSuspenseQuery(q.organizations());
  const { data: lots } = useSuspenseQuery(q.lots());
  const canEdit = useCan("thresholds.update");
  const [editing, setEditing] = useState(false);
  const org = orgs.find((o) => o.organizationId === me.organizationId);
  const now = Date.now();
  const usable = lots.filter((l) => !(l.expiryAt && new Date(l.expiryAt).getTime() <= now));
  const ready = readiness.filter((r) => r.gaps === 0).length;

  return (
    <>
      <PageHeader eyebrow="Insight" title="Winter readiness" description="Stock is compared with minimums your organization configured. They are your own planning thresholds, not official regulations."
        actions={canEdit && org && <Button size="sm" variant="outline" onClick={() => setEditing(true)}><Settings2 /> Edit thresholds</Button>} />
      <section className="glass mb-5 grid grid-cols-2 gap-x-4 gap-y-5 rounded-xl p-4 md:grid-cols-3 xl:grid-cols-6">
        <Metric label="No gaps recorded" value={ready} unit={`/ ${readiness.length}`} hint="shelters" tone={ready === readiness.length ? "ok" : "warn"} />
        {GROUPS.map(([label, cats]) => <Metric key={label} label={label} value={usable.filter((l) => cats.includes(l.category)).reduce((n, l) => n + l.availableQuantity, 0)} hint="usable units in network" />)}
        <Metric label="Open issues" value={readiness.reduce((n, r) => n + r.openIncidents, 0)} hint={`${readiness.reduce((n, r) => n + r.unfulfilledRequirements, 0)} unfulfilled requirements`} tone={readiness.some((r) => r.openIncidents) ? "danger" : undefined} />
      </section>

      {readiness.length === 0 && <Panel><EmptyState title="No shelters to assess" /></Panel>}
      <ul className="space-y-5">
        {[...readiness].sort((a, b) => b.gaps - a.gaps).map((r) => (
          <li key={r.facilityId}>
            <Panel flush>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
                <Link to="/facilities/$facilityId" params={{ facilityId: r.facilityId }} className="text-sm font-semibold hover:underline">{r.facilityName}</Link>
                <StatusBadge value="x" tone={r.gaps === 0 ? "ok" : r.gaps > 3 ? "danger" : "warn"} label={r.gaps === 0 ? "No gaps recorded" : `${r.gaps} gap${r.gaps === 1 ? "" : "s"} to close`} />
              </div>
              <p className="border-b border-border/70 bg-muted px-4 py-3 text-sm">{r.explanation}</p>
              <div className="grid gap-x-8 gap-y-4 p-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
                <div>
                  <p className="eyebrow mb-2">Stock against configured minimums</p>
                  {r.lines.length === 0 ? <p className="text-sm text-muted-foreground">No thresholds configured for this organization.</p> : (
                    <ul className="space-y-2">
                      {r.lines.map((l) => (
                        <li key={l.resourceId} className="grid grid-cols-[1.1rem_minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-2 text-sm">
                          {l.met ? <Check className="size-4 text-ok" aria-label="Met" /> : <X className="size-4 text-danger" aria-label="Below threshold" />}
                          <span className="truncate">{l.resourceName}<span className="block text-[0.65rem] text-muted-foreground">{categoryName(l.category)}</span></span>
                          <span className="relative h-2 overflow-hidden rounded-full bg-muted"><span className={cn("absolute inset-y-0 left-0 rounded-full", l.met ? "bg-ok" : "bg-danger")} style={{ width: `${Math.min(100, (l.onHand / Math.max(1, l.threshold)) * 100)}%` }} /></span>
                          <span className="text-xs text-muted-foreground tnum">{l.onHand} / {l.threshold} {l.unit}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="space-y-3 text-sm">
                  <div><p className="eyebrow mb-1">Water, sanitation and utilities</p>
                    {r.utilitiesDown.length === 0 && r.utilitiesNotVerified.length === 0 ? <p className="text-ok">All utilities verified working.</p> : <>
                      {r.utilitiesDown.length > 0 && <p className="text-danger">Limited or unavailable: {r.utilitiesDown.join(", ")}</p>}
                      {r.utilitiesNotVerified.length > 0 && <StaleNote>Not verified: {r.utilitiesNotVerified.join(", ")}</StaleNote>}
                    </>}
                  </div>
                  <div><p className="eyebrow mb-1">Open maintenance issues</p><p>{r.openIncidents ? <Link to="/incidents" search={{ facility: r.facilityId }} className="text-primary hover:underline">{r.openIncidents} open</Link> : "None"}</p></div>
                  <div><p className="eyebrow mb-1">Unfulfilled requirements</p><p>{r.unfulfilledRequirements ? <Link to="/requirements" search={{ facility: r.facilityId }} className="text-primary hover:underline">{r.unfulfilledRequirements} open</Link> : "None"}</p></div>
                </div>
              </div>
            </Panel>
          </li>
        ))}
      </ul>
      {editing && org && <Thresholds org={org} onClose={() => setEditing(false)} />}
    </>
  );
}

function Thresholds({ org, onClose }: { org: Organization; onClose: () => void }) {
  const winter = CATALOGUE.filter((r) => CATEGORIES.find((c) => c.id === r.category)?.winterRelevant);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(org.configuration.winterThresholds).map(([k, v]) => [k, String(v)])));
  const save = useAction(() => api.updateWinterThresholds(org.organizationId, Object.fromEntries(Object.entries(values).filter(([, v]) => v !== "" && Number(v) > 0).map(([k, v]) => [k, Math.round(Number(v))]))), {
    success: () => "Winter thresholds updated.", silentError: true, onDone: onClose,
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Winter minimums for {org.name}</DialogTitle><DialogDescription>Minimum usable stock each shelter should hold. Leave a field empty to stop tracking that resource. These are your organization's planning figures.</DialogDescription></DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
          <div className="grid max-h-[55dvh] gap-x-4 gap-y-3 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
            {winter.map((r) => <Field key={r.resourceId} label={`${r.name} (${r.unit})`}><TextInput type="number" min={0} value={values[r.resourceId] ?? ""} onChange={(e) => setValues((p) => ({ ...p, [r.resourceId]: e.target.value }))} placeholder="Not tracked" /></Field>)}
          </div>
          {save.error && <ErrorPanel error={save.error} className="mt-4" />}
          <DialogFooter className="mt-5"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={save.isPending}>{save.isPending && <Spinner />} Save thresholds</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
