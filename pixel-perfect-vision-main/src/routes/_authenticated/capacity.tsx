import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { CapacityBar, CheckChips, EmptyState, ErrorPanel, Field, Mono, PageHeader, Panel, Select, Spinner, StaleNote, StatusBadge, TextInput, useAction } from "@/components/common/ui";
import { ReservationList } from "@/components/features/capacity";
import { ConfirmDialog } from "@/components/features/dialogs";
import { Button } from "@/components/ui/button";
import { availableBeds } from "@/domain/capacity";
import { ACCESSIBILITY_FEATURES, FACILITY_TYPE_LABEL, type FacilityType, type PlacementOption, type PlacementResult } from "@/domain/types";
import { humanize } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { api, newIdempotencyKey } from "@/services/api";
import { q } from "@/services/api/queries";

export const Route = createFileRoute("/_authenticated/capacity")({
  head: () => pageHead("Capacity and placement", "Network capacity, placement recommendations and reserved places."),
  loader: ({ context: { queryClient: c } }) => Promise.all([c.ensureQueryData(q.facilities()), c.ensureQueryData(q.reservations())]),
  component: CapacityPage,
});

const newCaseRef = () => `CASE-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

function CapacityPage() {
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const reservations = useSuspenseQuery(q.reservations()).data.filter((r) => r.kind === "CAPACITY");
  const [caseRef, setCaseRef] = useState(newCaseRef);
  const [groupSize, setGroupSize] = useState("2");
  const [needs, setNeeds] = useState<string[]>([]);
  const [type, setType] = useState("");
  const [origin, setOrigin] = useState("");
  const [result, setResult] = useState<PlacementResult | null>(null);
  const [chosen, setChosen] = useState<PlacementOption | null>(null);
  const name = (id: string) => facilities.find((f) => f.facilityId === id)?.name ?? id;

  const recommend = useAction(() => api.recommendPlacement({ caseRef, groupSize: Number(groupSize), accessibilityNeeds: needs, facilityType: (type || null) as FacilityType | null, originFacilityId: origin || null }), {
    silentError: true, onDone: setResult,
  });
  const reserve = useAction((o: PlacementOption) => api.reserveCapacity(o.facilityId, { count: Number(groupSize), caseRef, idempotencyKey: newIdempotencyKey(), expectedVersion: o.facilityVersion }), {
    success: (r) => `${r.quantity} places reserved at ${name(r.facilityId)} as ${r.reservationId}.`, silentError: true,
    onDone: () => { setChosen(null); setResult(null); setCaseRef(newCaseRef()); },
  });

  return (
    <>
      <PageHeader eyebrow="Network" title="Capacity and placement" description="See where places are free, get a ranked recommendation for a group, and hold places with a reservation. Staff confirm every placement." />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="space-y-5">
          <Panel flush title="Capacity by facility">
            <ul className="divide-y divide-border/60">
              {facilities.map((f) => (
                <li key={f.facilityId} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <Link to="/facilities/$facilityId" params={{ facilityId: f.facilityId }} search={{ tab: "capacity" }} className="min-w-0 truncate text-sm font-medium hover:underline">{f.name}</Link>
                    <StatusBadge value={f.operationalStatus} />
                  </div>
                  <CapacityBar {...f.capacity} className="mt-2" />
                  <p className="mt-1 text-xs text-muted-foreground tnum">{availableBeds(f.capacity)} available · {f.capacity.occupied} occupied · {f.capacity.reserved} reserved · {f.capacity.outOfService} out of service · {f.capacity.total} total</p>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel flush title="Reserved places" description="Admit when the group arrives, or release the hold.">
            {reservations.length ? <ReservationList reservations={reservations} facilityName={name} /> : <EmptyState title="No capacity reservations" />}
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Find a placement" description="Use an anonymous group reference. No names, diagnoses or personal details are stored.">
            <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); recommend.mutate(undefined); }}>
              <Field label="Anonymous reference" required><TextInput value={caseRef} onChange={(e) => setCaseRef(e.target.value.toUpperCase())} pattern="[A-Z0-9\-]{4,20}" required className="font-mono" /></Field>
              <Field label="Group size" required><TextInput type="number" min={1} max={200} value={groupSize} onChange={(e) => setGroupSize(e.target.value)} required /></Field>
              <Field label="Currently at (optional)" hint="Used to rank by distance"><Select value={origin} onChange={(e) => setOrigin(e.target.value)}><option value="">Not at a facility</option>{facilities.map((f) => <option key={f.facilityId} value={f.facilityId}>{f.name}</option>)}</Select></Field>
              <Field label="Facility type (optional)"><Select value={type} onChange={(e) => setType(e.target.value)}><option value="">Any type</option>{Object.entries(FACILITY_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Accessibility conditions required" className="sm:col-span-2"><CheckChips options={ACCESSIBILITY_FEATURES} value={needs} onChange={setNeeds} /></Field>
              {recommend.error && <ErrorPanel error={recommend.error} className="sm:col-span-2" />}
              <div className="sm:col-span-2"><Button type="submit" disabled={recommend.isPending}>{recommend.isPending && <Spinner />} Recommend facilities</Button></div>
            </form>
          </Panel>

          {result && (
            <Panel flush variant="glass" title={`Recommendation for ${result.request.caseRef}`} description={result.note}>
              {result.options.length === 0 && <EmptyState title="No facility meets every requirement" description="See below for why each facility was ruled out." />}
              <ol className="divide-y divide-border/60">
                {result.options.map((o, i) => (
                  <li key={o.facilityId} className="p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold"><span className="mr-2 text-muted-foreground tnum">{i + 1}.</span>{o.facilityName}</p>
                      <span className="flex items-center gap-2"><Mono>score {o.score.toFixed(3)}</Mono><Button size="sm" onClick={() => setChosen(o)}>Reserve {groupSize} places</Button></span>
                    </div>
                    <ul className="mt-2 list-inside list-disc space-y-0.5 text-xs text-muted-foreground">{o.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                    {o.cautions.map((c) => <p key={c} className="mt-2"><StaleNote>{c}</StaleNote></p>)}
                  </li>
                ))}
              </ol>
              {result.rejected.length > 0 && (
                <div className="border-t border-border/70 p-4">
                  <p className="eyebrow mb-2">Ruled out by hard constraints</p>
                  <ul className="space-y-1.5 text-xs">
                    {result.rejected.map((r) => <li key={r.facilityId + r.code} className="flex flex-wrap items-center gap-2"><span className="font-medium">{r.facilityName}</span><StatusBadge value={r.code} tone="muted" label={humanize(r.code)} /><span className="text-muted-foreground">{r.reason}</span></li>)}
                  </ul>
                </div>
              )}
            </Panel>
          )}
          {reserve.error && <ErrorPanel error={reserve.error} onRetry={() => { reserve.reset(); recommend.mutate(undefined); }} />}
          <p className="flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" />A reservation checks capacity and holds the places in one step. If two people reserve the same places at once, only one succeeds.</p>
        </div>
      </div>
      <ConfirmDialog open={!!chosen} pending={reserve.isPending} title={`Reserve ${groupSize} places at ${chosen?.facilityName ?? ""}?`}
        description={`This holds the places for ${caseRef} for 12 hours. Confirm with the receiving facility before sending anyone.`} confirmLabel="Reserve places"
        onCancel={() => setChosen(null)} onConfirm={() => chosen && reserve.mutate(chosen)} />
    </>
  );
}
