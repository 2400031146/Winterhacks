import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { AuthFrame } from "@/components/auth/AuthFrame";
import { BrandLoader } from "@/components/brand/HavenMeshMark";
import { RouteError } from "@/components/common/route-states";
import { CheckChips, ErrorPanel, Field, Select, Spinner, TextArea, useAction } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { homeRouteFor } from "@/domain/permissions";
import { ROLE_LABEL, type Role } from "@/domain/types";
import { api } from "@/services/api";
import { q } from "@/services/api/queries";
import { signOut } from "@/services/auth";
import { getSession } from "@/services/session";

export const Route = createFileRoute("/onboarding")({
  ssr: false,
  beforeLoad: () => {
    if (!getSession()) throw redirect({ to: "/login" });
  },
  loader: async ({ context: { queryClient: c } }) => {
    const me = await c.ensureQueryData(q.me());
    if (me.onboarded) throw redirect({ to: homeRouteFor(me.role) });
    await Promise.all([c.ensureQueryData(q.organizations()), c.ensureQueryData(q.facilities())]);
    return null;
  },
  head: () => ({
    meta: [
      { title: "Set up your profile — HavenMesh" },
      { name: "description", content: "Tell your coordinator which role and facilities you need in HavenMesh." },
      { property: "og:title", content: "Set up your profile — HavenMesh" },
      { property: "og:description", content: "Tell your coordinator which role and facilities you need in HavenMesh." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  pendingComponent: () => <BrandLoader />,
  errorComponent: RouteError,
  component: Onboarding,
});

const REQUESTABLE: Role[] = ["FIELD_VOLUNTEER", "MAINTENANCE_STAFF", "INVENTORY_COORDINATOR", "FACILITY_MANAGER"];
const ROLE_GUIDE: Record<string, string[]> = {
  FIELD_VOLUNTEER: ["See pickups and deliveries assigned to you", "Accept a task and confirm pickup", "Report a problem you notice on site"],
  MAINTENANCE_STAFF: ["See incidents assigned to you", "Record progress and resolution notes", "Report the status of utilities you checked"],
  INVENTORY_COORDINATOR: ["Register donated and purchased stock", "Prepare outgoing transfers", "Count and confirm received transfers"],
  FACILITY_MANAGER: ["Record admissions, departures and bed availability", "Submit resource requirements", "Assign incidents and write shift handoffs"],
};

function Onboarding() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: me } = useSuspenseQuery(q.me());
  const { data: orgs } = useSuspenseQuery(q.organizations());
  // Facility names of the organization are not visible before access is granted, so ask in words.
  const [role, setRole] = useState<Role>("FIELD_VOLUNTEER");
  const [sites, setSites] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const org = orgs.find((o) => o.organizationId === me.organizationId);
  const save = useAction(() => api.completeOnboarding({ requestedRole: ROLE_LABEL[role], requestedFacilityIds: [], responsibilities: [notes.trim(), sites.length ? `Usually works: ${sites.join(", ")}.` : ""].filter(Boolean).join(" ") }), {
    success: () => "Profile saved. Your coordinator has been asked to grant access.", silentError: true,
    onDone: (u) => {
      qc.setQueryData(q.me().queryKey, u);
      void navigate({ to: homeRouteFor(u.role) });
    },
  });
  return (
    <AuthFrame title={`Welcome, ${me.name.split(" ")[0]}`} description={`Complete your profile for ${org?.name ?? "your organization"}. You start as a ${ROLE_LABEL[me.role].toLowerCase()} with no facility access until a coordinator grants it.`}
      footer={<button type="button" className="text-primary hover:underline" onClick={() => { signOut(); qc.clear(); void navigate({ to: "/login" }); }}>Sign out</button>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
        <Field label="Role you need" hint="This is a request. Coordinator and administrator roles are granted separately."><Select value={role} onChange={(e) => setRole(e.target.value as Role)}>{REQUESTABLE.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></Field>
        <div className="rounded-lg bg-muted p-3">
          <p className="eyebrow mb-1.5">As a {ROLE_LABEL[role].toLowerCase()} you will</p>
          <ul className="list-inside list-disc space-y-0.5 text-sm">{(ROLE_GUIDE[role] ?? []).map((g) => <li key={g}>{g}</li>)}</ul>
        </div>
        <Field label="When you usually work"><CheckChips options={["Day shifts", "Night shifts", "Weekends", "On call"]} value={sites} onChange={setSites} /></Field>
        <Field label="What you are responsible for" hint="Include which shelters you work at, so the coordinator can assign them. No personal details of residents."><TextArea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} required minLength={5} /></Field>
        {save.error && <ErrorPanel error={save.error} />}
        <Button type="submit" className="w-full" disabled={save.isPending}>{save.isPending && <Spinner />} Save and continue</Button>
      </form>
    </AuthFrame>
  );
}
