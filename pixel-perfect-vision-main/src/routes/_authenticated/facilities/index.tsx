import { zodResolver } from "@hookform/resolvers/zod";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Boxes, Plus, Wrench } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { CapacityBar, CheckChips, DataTable, ErrorPanel, Field, Mono, PageHeader, Panel, Select, Spinner, StaleNote, StatusBadge, TextInput, useAction, type Column } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { availableBeds } from "@/domain/capacity";
import { ACCESSIBILITY_FEATURES, AMENITIES, FACILITY_STATUSES, FACILITY_TYPE_LABEL, type Facility, type FacilityType } from "@/domain/types";
import { useCan, useMe } from "@/hooks/use-me";
import { humanize, timeAgo } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { api, DEMO_MODE } from "@/services/api";
import { q } from "@/services/api/queries";

interface Search { q?: string; status?: string; type?: string; org?: string; min?: number }

export const Route = createFileRoute("/_authenticated/facilities/")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = {};
    for (const k of ["q", "status", "type", "org"] as const) {
      const v = s[k];
      if (typeof v === "string" && v) out[k] = v;
    }
    const min = Number(s["min"]);
    if (Number.isFinite(min) && min > 0) out.min = min;
    return out;
  },
  head: () => pageHead("Facilities", "Directory of shelters with capacity, status and last report time."),
  loader: ({ context: { queryClient: c } }) => Promise.all([c.ensureQueryData(q.facilities()), c.ensureQueryData(q.organizations())]),
  component: Facilities,
});

function Facilities() {
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const { data: orgs } = useSuspenseQuery(q.organizations());
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const canCreate = useCan("facility.create");
  const [creating, setCreating] = useState(false);
  const set = (patch: Search) => void navigate({ to: ".", search: (p) => ({ ...p, ...patch }), replace: true });
  const orgName = (id: string) => orgs.find((o) => o.organizationId === id)?.name ?? id;

  const text = (search.q ?? "").toLowerCase();
  const rows = facilities.filter((f) =>
    (!text || `${f.name} ${f.facilityId} ${f.address} ${f.city}`.toLowerCase().includes(text)) &&
    (!search.status || f.operationalStatus === search.status) &&
    (!search.type || f.facilityType === search.type) &&
    (!search.org || f.organizationId === search.org) &&
    (!search.min || availableBeds(f.capacity) >= search.min));

  const columns: Column<Facility>[] = [
    { key: "name", header: "Facility", cell: (f) => (
      <Link to="/facilities/$facilityId" params={{ facilityId: f.facilityId }} className="block min-w-0" onClick={(e) => e.stopPropagation()}>
        <span className="block truncate font-medium">{f.name}</span><Mono>{f.facilityId}</Mono>
      </Link>) },
    { key: "org", header: "Organization", hideBelow: "xl", cell: (f) => <span className="text-muted-foreground">{orgName(f.organizationId)}</span> },
    { key: "loc", header: "Location", hideBelow: "lg", cell: (f) => <span className="text-muted-foreground">{f.city}</span> },
    { key: "type", header: "Type", hideBelow: "md", cell: (f) => FACILITY_TYPE_LABEL[f.facilityType] },
    { key: "cap", header: "Capacity", cell: (f) => (
      <div className="min-w-28"><CapacityBar {...f.capacity} /><span className="mt-1 block text-xs text-muted-foreground tnum">{availableBeds(f.capacity)} free · {f.capacity.occupied}/{f.capacity.total}</span></div>) },
    { key: "status", header: "Status", cell: (f) => <StatusBadge value={f.operationalStatus} /> },
    { key: "upd", header: "Last updated", hideBelow: "md", cell: (f) => Date.now() - new Date(f.lastReportedAt).getTime() > 24 * 3_600_000 ? <StaleNote>{timeAgo(f.lastReportedAt)}</StaleNote> : <Mono>{timeAgo(f.lastReportedAt)}</Mono> },
    { key: "act", header: "", hideBelow: "sm", className: "text-right", cell: (f) => (
      <span className="inline-flex gap-1" onClick={(e) => e.stopPropagation()}>
        <Button asChild size="icon" variant="ghost" aria-label={`Open inventory for ${f.name}`}><Link to="/inventory" search={{ facility: f.facilityId }}><Boxes /></Link></Button>
        <Button asChild size="icon" variant="ghost" aria-label={`View incidents for ${f.name}`}><Link to="/facilities/$facilityId" params={{ facilityId: f.facilityId }} search={{ tab: "incidents" }}><Wrench /></Link></Button>
      </span>) },
  ];
  const nav = useNavigate();

  return (
    <>
      <PageHeader eyebrow="Network" title="Facilities" description="Every shelter you are authorized to see, with its current capacity and status."
        actions={canCreate && <Button size="sm" onClick={() => setCreating(true)}><Plus /> Register facility</Button>} />
      <Panel flush>
        <div className="grid gap-2 border-b border-border/70 p-3 sm:grid-cols-2 lg:grid-cols-5">
          <TextInput placeholder="Search name, ID or location" value={search.q ?? ""} onChange={(e) => set({ q: e.target.value })} aria-label="Search facilities" />
          <Select value={search.status ?? ""} onChange={(e) => set({ status: e.target.value })} aria-label="Status"><option value="">All statuses</option>{FACILITY_STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}</Select>
          <Select value={search.type ?? ""} onChange={(e) => set({ type: e.target.value })} aria-label="Facility type"><option value="">All types</option>{Object.entries(FACILITY_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          <Select value={search.org ?? ""} onChange={(e) => set({ org: e.target.value })} aria-label="Organization"><option value="">All organizations</option>{orgs.map((o) => <option key={o.organizationId} value={o.organizationId}>{o.name}</option>)}</Select>
          <Select value={String(search.min ?? "")} onChange={(e) => set({ min: Number(e.target.value) })} aria-label="Minimum available places"><option value="">Any availability</option><option value="1">At least 1 place</option><option value="5">At least 5 places</option><option value="20">At least 20 places</option></Select>
        </div>
        <DataTable columns={columns} rows={rows} rowKey={(f) => f.facilityId} onRowClick={(f) => void nav({ to: "/facilities/$facilityId", params: { facilityId: f.facilityId } })} />
      </Panel>
      {creating && <CreateFacility onClose={() => setCreating(false)} />}
    </>
  );
}

const schema = z.object({
  name: z.string().trim().min(3, "Enter at least 3 characters").max(80),
  facilityType: z.enum(["NIGHT_SHELTER", "FAMILY_SHELTER", "WINTER_TEMPORARY", "COMMUNITY_HALL"]),
  organizationId: z.string().min(1, "Choose an organization"),
  address: z.string().trim().min(5, "Enter the address").max(160),
  city: z.string().trim().min(2, "Enter the city or area").max(60),
  lat: z.preprocess((v) => typeof v === "string" && !v.trim() ? undefined : v, z.coerce.number().min(-90, "Latitude must be between -90 and 90").max(90, "Latitude must be between -90 and 90")),
  lng: z.preprocess((v) => typeof v === "string" && !v.trim() ? undefined : v, z.coerce.number().min(-180, "Longitude must be between -180 and 180").max(180, "Longitude must be between -180 and 180")),
  totalBeds: z.coerce.number().int("Whole number").min(1, "At least 1 bed").max(5000),
  schedule: z.string().trim().min(2, "Enter the operating schedule").max(80),
  managerId: z.string(),
  accessibility: z.array(z.string()),
  amenities: z.array(z.string()),
});

function CreateFacility({ onClose }: { onClose: () => void }) {
  const me = useMe();
  const { data: orgs } = useSuspenseQuery(q.organizations());
  const { data: staff } = useSuspenseQuery(q.staff());
  const navigate = useNavigate();
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: "", facilityType: "NIGHT_SHELTER" as FacilityType, organizationId: me.organizationId ?? "", address: "", city: "", lat: "", lng: "", totalBeds: "", schedule: "Open 24 hours", managerId: "", accessibility: [] as string[], amenities: [] as string[] },
  });
  const create = useAction((v: z.output<typeof schema>) => api.createFacility({ ...v, managerId: v.managerId || null }), {
    success: (f) => `${f.name} registered as ${f.facilityId}.`,
    silentError: true,
    onDone: (f) => {
      onClose();
      void navigate({ to: "/facilities/$facilityId", params: { facilityId: f.facilityId } });
    },
  });
  const err = form.formState.errors;
  const orgId = form.watch("organizationId");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Register a facility</DialogTitle><DialogDescription>The facility starts operational with all beds available.{DEMO_MODE && " In demo mode, use demonstration coordinates only."}</DialogDescription></DialogHeader>
        <form onSubmit={form.handleSubmit((v) => create.mutate(v))} className="grid gap-4 sm:grid-cols-2" noValidate>
          <Field label="Facility name" required error={err.name?.message} className="sm:col-span-2"><TextInput {...form.register("name")} /></Field>
          <Field label="Facility type" required><Select {...form.register("facilityType")}>{Object.entries(FACILITY_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Organization" required error={err.organizationId?.message}><Select {...form.register("organizationId")}><option value="">Choose…</option>{orgs.filter((o) => o.status === "ACTIVE").map((o) => <option key={o.organizationId} value={o.organizationId}>{o.name}</option>)}</Select></Field>
          <Field label="Address" required error={err.address?.message} className="sm:col-span-2"><TextInput {...form.register("address")} /></Field>
          <Field label="City or area" required error={err.city?.message}><TextInput {...form.register("city")} /></Field>
          <Field label="Total beds" required error={err.totalBeds?.message}><TextInput type="number" min={1} inputMode="numeric" {...form.register("totalBeds")} /></Field>
          <Field label="Latitude" required error={err.lat?.message}><TextInput inputMode="decimal" placeholder="28.6400" {...form.register("lat")} /></Field>
          <Field label="Longitude" required error={err.lng?.message}><TextInput inputMode="decimal" placeholder="77.2200" {...form.register("lng")} /></Field>
          <Field label="Operating schedule" required error={err.schedule?.message}><TextInput {...form.register("schedule")} /></Field>
          <Field label="Authorized manager"><Select {...form.register("managerId")}><option value="">Not assigned yet</option>{staff.filter((s) => s.role === "FACILITY_MANAGER" && s.organizationId === orgId).map((s) => <option key={s.userId} value={s.userId}>{s.name}</option>)}</Select></Field>
          <Field label="Accessibility features" className="sm:col-span-2"><Controller control={form.control} name="accessibility" render={({ field }) => <CheckChips options={ACCESSIBILITY_FEATURES} value={field.value} onChange={field.onChange} />} /></Field>
          <Field label="Available facilities" className="sm:col-span-2"><Controller control={form.control} name="amenities" render={({ field }) => <CheckChips options={AMENITIES} value={field.value} onChange={field.onChange} />} /></Field>
          {create.error && <ErrorPanel error={create.error} className="sm:col-span-2" />}
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>{create.isPending && <Spinner />} Register facility</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
