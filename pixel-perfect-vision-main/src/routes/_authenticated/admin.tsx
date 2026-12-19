import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";
import { DataTable, ErrorPanel, Field, Mono, PageHeader, Panel, Select, Spinner, StatusBadge, TextInput, useAction, type Column } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ROLE_LABEL, type AuditEvent, type Organization } from "@/domain/types";
import { useCan, useMe } from "@/hooks/use-me";
import { fmtDate, fmtDateTime, humanize } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { api, DEMO_MODE } from "@/services/api";
import { q } from "@/services/api/queries";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => pageHead("Administration", "Organizations, configuration, access and the audit trail."),
  loader: ({ context: { queryClient: c } }) => Promise.all([c.ensureQueryData(q.organizations()), c.ensureQueryData(q.audit()), c.ensureQueryData(q.staff()), c.ensureQueryData(q.facilities())]),
  component: Admin,
});

function Admin() {
  const me = useMe();
  const { data: orgs } = useSuspenseQuery(q.organizations());
  const { data: audit } = useSuspenseQuery(q.audit());
  const { data: staff } = useSuspenseQuery(q.staff());
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const canManage = useCan("org.manage");
  const [creating, setCreating] = useState(false);
  const [actionFilter, setActionFilter] = useState("");
  const setStatus = useAction(({ id, status }: { id: string; status: Organization["status"] }) => api.setOrganizationStatus(id, status), { success: (o) => `${o.name} is now ${o.status.toLowerCase()}.` });
  const who = (id: string) => staff.find((s) => s.userId === id)?.name ?? id;
  const kinds = [...new Set(audit.map((a) => a.action.split(".")[0] ?? ""))].sort();

  const orgCols: Column<Organization>[] = [
    { key: "n", header: "Organization", cell: (o) => <><span className="font-medium">{o.name}</span><Mono className="block">{o.organizationId}</Mono></> },
    { key: "t", header: "Type", hideBelow: "md", cell: (o) => humanize(o.type) },
    { key: "c", header: "Contact", hideBelow: "lg", cell: (o) => <span className="text-muted-foreground">{o.contact}</span> },
    { key: "f", header: "Facilities", cell: (o) => <span className="tnum">{facilities.filter((f) => f.organizationId === o.organizationId).length}</span> },
    { key: "d", header: "Registered", hideBelow: "md", cell: (o) => <Mono>{fmtDate(o.createdAt)}</Mono> },
    { key: "s", header: "Status", cell: (o) => <StatusBadge value={o.status} /> },
    { key: "a", header: "", className: "text-right", cell: (o) => canManage ? (
      <span className="inline-flex gap-1.5">
        {o.status !== "ACTIVE" && <Button size="sm" variant="outline" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: o.organizationId, status: "ACTIVE" })}>{o.status === "PENDING" ? "Approve" : "Reinstate"}</Button>}
        {o.status === "ACTIVE" && <Button size="sm" variant="ghost" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: o.organizationId, status: "SUSPENDED" })}>Suspend</Button>}
      </span>) : null },
  ];
  const auditCols: Column<AuditEvent>[] = [
    { key: "t", header: "Time (UTC)", cell: (e) => <Mono>{fmtDateTime(e.timestamp)}</Mono> },
    { key: "a", header: "Action", hideBelow: "sm", cell: (e) => <Mono className="text-foreground">{e.action}</Mono> },
    { key: "s", header: "Summary", cell: (e) => e.summary },
    { key: "e", header: "Entity", hideBelow: "lg", cell: (e) => <Mono>{e.entityId}</Mono> },
    { key: "u", header: "Actor", hideBelow: "md", cell: (e) => who(e.actorId) },
  ];
  const myOrg = orgs.find((o) => o.organizationId === me.organizationId);

  return (
    <>
      <PageHeader eyebrow="Insight" title="Administration" description={canManage ? "Register and approve organizations, and inspect platform activity." : "Your organization's configuration and its audit trail."}
        actions={canManage && <Button size="sm" onClick={() => setCreating(true)}><Plus /> Register organization</Button>} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Panel flush title={canManage ? "Organizations" : "Organization"}><DataTable columns={orgCols} rows={orgs} rowKey={(o) => o.organizationId} /></Panel>
        <div className="space-y-5">
          <Panel variant="glass" title="System">
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Data source</dt><dd>{DEMO_MODE ? <StatusBadge value="x" tone="warn" label="Demo data in this browser" /> : <StatusBadge value="x" tone="ok" label="Live API" />}</dd>
              <dt className="text-muted-foreground">API</dt><dd><Mono className="text-foreground">{DEMO_MODE ? "not configured (VITE_API_BASE_URL unset)" : "/api/v1"}</Mono></dd>
              <dt className="text-muted-foreground">Signed in as</dt><dd>{me.name} · {ROLE_LABEL[me.role]}</dd>
              <dt className="text-muted-foreground">Accounts</dt><dd className="tnum">{staff.length} visible to you</dd>
            </dl>
            {DEMO_MODE && <p className="mt-3 text-xs text-muted-foreground">Demo mode keeps everything in this browser only. Use “Reset demo data” in the profile menu to return to the starting dataset.</p>}
          </Panel>
          {myOrg && (
            <Panel title="Operating rules" description={myOrg.name}>
              <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">A report is stale after</dt><dd className="tnum">{myOrg.configuration.staleReportHours} hours</dd>
                <dt className="text-muted-foreground">Maximum transfer distance</dt><dd className="tnum">{myOrg.configuration.maxTransferKm} km</dd>
                <dt className="text-muted-foreground">Winter minimums configured</dt><dd className="tnum">{Object.keys(myOrg.configuration.winterThresholds).length} resources</dd>
              </dl>
              <Button asChild size="sm" variant="outline" className="mt-4"><Link to="/winter-readiness">Review winter thresholds</Link></Button>
            </Panel>
          )}
        </div>
      </div>
      <Panel flush className="mt-5" title="Audit trail" description="Append-only. Showing the most recent 200 events you are allowed to see."
        actions={<Select value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} aria-label="Filter by area" className="w-40"><option value="">All areas</option>{kinds.map((k) => <option key={k} value={k}>{humanize(k)}</option>)}</Select>}>
        <DataTable columns={auditCols} rows={audit.filter((a) => !actionFilter || a.action.startsWith(`${actionFilter}.`))} rowKey={(e) => e.eventId} />
      </Panel>
      {creating && <CreateOrg onClose={() => setCreating(false)} />}
    </>
  );
}

function CreateOrg({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [type, setType] = useState<Organization["type"]>("NGO_NETWORK");
  const [contact, setContact] = useState("");
  const create = useAction(() => api.createOrganization({ name, type, contact }), { success: (o) => `${o.name} registered; approve it to activate.`, silentError: true, onDone: onClose });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Register an organization</DialogTitle><DialogDescription>New organizations start as pending and cannot add facilities until approved.</DialogDescription></DialogHeader>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); create.mutate(undefined); }}>
          <Field label="Organization name" required><TextInput value={name} onChange={(e) => setName(e.target.value)} minLength={3} maxLength={80} required /></Field>
          <Field label="Type" required><Select value={type} onChange={(e) => setType(e.target.value as Organization["type"])}><option value="NGO_NETWORK">NGO network</option><option value="MUNICIPAL">Municipal operator</option><option value="COMMUNITY_RELIEF">Community relief</option></Select></Field>
          <Field label="Operations contact email" required><TextInput type="email" value={contact} onChange={(e) => setContact(e.target.value)} maxLength={120} required /></Field>
          {create.error && <ErrorPanel error={create.error} />}
          <DialogFooter><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending && <Spinner />} Register</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
