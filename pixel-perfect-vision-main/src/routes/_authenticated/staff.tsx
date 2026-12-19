import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { CheckChips, DataTable, EmptyState, ErrorPanel, Field, Mono, PageHeader, Panel, Select, Spinner, StatusBadge, useAction, type Column } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCan, useMe } from "@/hooks/use-me";
import { api } from "@/services/api";
import type { Facility, Role } from "@/domain/types";
import { isIncidentOpen, isTransferActive } from "@/domain/workflows";
import { ROLE_LABEL, type User } from "@/domain/types";
import { fmtDateTime } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { q } from "@/services/api/queries";

export const Route = createFileRoute("/_authenticated/staff")({
  validateSearch: (s: Record<string, unknown>): { role?: string } => (typeof s["role"] === "string" && s["role"] ? { role: s["role"] } : {}),
  head: () => pageHead("Staff and shifts", "Who is assigned where, on which shift, and what they are responsible for."),
  loader: ({ context: { queryClient: c } }) => Promise.all([c.ensureQueryData(q.staff()), c.ensureQueryData(q.shifts()), c.ensureQueryData(q.facilities()), c.ensureQueryData(q.incidents()), c.ensureQueryData(q.transfers())]),
  component: Staff,
});

function Staff() {
  const { data: staff } = useSuspenseQuery(q.staff());
  const { data: shifts } = useSuspenseQuery(q.shifts());
  const { data: facilities } = useSuspenseQuery(q.facilities());
  const { data: incidents } = useSuspenseQuery(q.incidents());
  const { data: transfers } = useSuspenseQuery(q.transfers());
  const me = useMe();
  const canManage = useCan("staff.manage");
  const [editing, setEditing] = useState<User | null>(null);
  const { role } = Route.useSearch();
  const navigate = Route.useNavigate();
  const fname = (id: string) => facilities.find((f) => f.facilityId === id)?.name ?? id;
  const now = Date.now();
  const rows = staff.filter((s) => !role || s.role === role);
  const columns: Column<User>[] = [
    { key: "n", header: "Name", cell: (s) => <><span className="font-medium">{s.name}</span><Mono className="block">{s.userId}</Mono></> },
    { key: "r", header: "Role", cell: (s) => ROLE_LABEL[s.role] },
    { key: "f", header: "Assigned facilities", hideBelow: "md", cell: (s) => <span className="text-muted-foreground">{s.role === "NETWORK_COORDINATOR" ? "All in organization" : s.facilityIds.map(fname).join(", ") || "—"}</span> },
    { key: "resp", header: "Responsibilities", hideBelow: "lg", cell: (s) => <span className="text-muted-foreground">{s.responsibilities || "—"}</span> },
    { key: "w", header: "Open work", hideBelow: "sm", cell: (s) => {
      const inc = incidents.filter((i) => i.assigneeId === s.userId && isIncidentOpen(i.status)).length;
      const trf = transfers.filter((t) => t.assignedVolunteerId === s.userId && isTransferActive(t.status)).length;
      return <span className="tnum text-muted-foreground">{inc} incident{inc === 1 ? "" : "s"} · {trf} transfer{trf === 1 ? "" : "s"}</span>;
    } },
    { key: "a", header: "Availability", cell: (s) => <StatusBadge value={s.availability} /> },
    { key: "m", header: "", className: "text-right", cell: (s) => canManage && s.userId !== me.userId && (me.role === "PLATFORM_ADMIN" || (s.role !== "PLATFORM_ADMIN" && s.role !== "NETWORK_COORDINATOR")) ? <Button size="sm" variant="ghost" onClick={() => setEditing(s)}>Manage access</Button> : null },
  ];
  return (
    <>
      <PageHeader eyebrow="Operations" title="Staff and shifts" description="Who is assigned where and on which shift. Access is granted here by coordinators and administrators — never by self-registration." />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Panel flush>
          <div className="border-b border-border/70 p-3 sm:w-64"><Select value={role ?? ""} onChange={(e) => void navigate({ to: ".", search: { role: e.target.value }, replace: true })} aria-label="Role"><option value="">All roles</option>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
          <DataTable columns={columns} rows={rows} rowKey={(s) => s.userId} />
        </Panel>
        <Panel flush title="Shifts" description="Times in UTC">
          {shifts.length === 0 ? <EmptyState title="No shifts scheduled" /> : (
            <ul className="divide-y divide-border/60">
              {[...shifts].sort((a, b) => a.startsAt.localeCompare(b.startsAt)).map((s) => {
                const on = new Date(s.startsAt).getTime() <= now && new Date(s.endsAt).getTime() > now;
                return (
                  <li key={s.shiftId} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <span className="min-w-0"><span className="block truncate font-medium">{staff.find((u) => u.userId === s.userId)?.name ?? s.userId} · {s.label}</span><span className="block truncate text-xs text-muted-foreground">{fname(s.facilityId)}</span><Mono>{fmtDateTime(s.startsAt)} → {fmtDateTime(s.endsAt)}</Mono></span>
                    <StatusBadge value={on ? "ON_SHIFT" : new Date(s.startsAt).getTime() > now ? "PENDING" : "CLOSED"} label={on ? "On now" : new Date(s.startsAt).getTime() > now ? "Upcoming" : "Ended"} />
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
      {editing && <ManageAccess user={editing} facilities={facilities.filter((f) => f.organizationId === editing.organizationId)} admin={me.role === "PLATFORM_ADMIN"} onClose={() => setEditing(null)} />}
    </>
  );
}

function ManageAccess({ user, facilities, admin, onClose }: { user: User; facilities: Facility[]; admin: boolean; onClose: () => void }) {
  const [role, setRole] = useState<Role>(user.role);
  const [names, setNames] = useState<string[]>(facilities.filter((f) => user.facilityIds.includes(f.facilityId)).map((f) => f.name));
  const roles = (Object.keys(ROLE_LABEL) as Role[]).filter((r) => admin || (r !== "PLATFORM_ADMIN" && r !== "NETWORK_COORDINATOR"));
  const save = useAction(() => api.updateStaff(user.userId, { role, facilityIds: facilities.filter((f) => names.includes(f.name)).map((f) => f.facilityId) }), {
    success: (u) => `Access updated for ${u.name}.`, silentError: true, onDone: onClose,
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Manage access for {user.name}</DialogTitle><DialogDescription>{user.responsibilities || "No onboarding notes."}</DialogDescription></DialogHeader>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
          <Field label="Role" hint={admin ? undefined : "Coordinator and administrator roles are granted by a platform administrator."}><Select value={role} onChange={(e) => setRole(e.target.value as Role)}>{roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></Field>
          <Field label="Assigned facilities">{facilities.length ? <CheckChips options={facilities.map((f) => f.name)} value={names} onChange={setNames} /> : <p className="text-sm text-muted-foreground">This organization has no facilities yet.</p>}</Field>
          {save.error && <ErrorPanel error={save.error} />}
          <DialogFooter><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={save.isPending}>{save.isPending && <Spinner />} Save access</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
