import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { Bell, ChevronRight, FlaskConical, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, RotateCcw, Search, Sun, WifiOff } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { HavenMeshLogo } from "@/components/brand/HavenMeshMark";
import { Mono, StatusBadge } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ROLE_LABEL } from "@/domain/types";
import { can } from "@/domain/permissions";
import { useMe } from "@/hooks/use-me";
import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";
import { DEMO_MODE } from "@/services/api";
import { q } from "@/services/api/queries";
import { signOut } from "@/services/auth";
import { resetDemoData } from "@/services/mock/demo-backend";
import { ALL_NAV, navFor, type NavItem } from "./nav";

function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const set = () => setOnline(navigator.onLine);
    set();
    window.addEventListener("online", set);
    window.addEventListener("offline", set);
    return () => {
      window.removeEventListener("online", set);
      window.removeEventListener("offline", set);
    };
  }, []);
  return online;
}

function NavList({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const me = useMe();
  const { pathname } = useLocation();
  return (
    <nav aria-label="Main" className="flex-1 space-y-5 overflow-y-auto px-2 py-4">
      {navFor(me.role).map((g) => (
        <div key={g.label}>
          {!collapsed && <p className="eyebrow mb-1.5 px-2.5">{g.label}</p>}
          <ul className="space-y-0.5">
            {g.items.map((item) => {
              const active = pathname === item.to || pathname.startsWith(`${item.to}/`);
              const link = (
                <Link to={item.to} {...(onNavigate ? { onClick: onNavigate } : {})} aria-current={active ? "page" : undefined}
                  className={cn("group flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors", collapsed && "justify-center px-0",
                    active ? "bg-primary/14 font-medium text-foreground shadow-[inset_2px_0_0_var(--primary)]" : "text-muted-foreground hover:bg-accent hover:text-foreground")}>
                  <item.icon className={cn("size-4 shrink-0", active && "text-primary")} />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              );
              return (
                <li key={item.to}>
                  {collapsed ? (
                    <Tooltip><TooltipTrigger asChild>{link}</TooltipTrigger><TooltipContent side="right">{item.label}</TooltipContent></Tooltip>
                  ) : link}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Breadcrumbs() {
  const { pathname } = useLocation();
  const item = [...ALL_NAV].sort((a, b) => b.to.length - a.to.length).find((n) => pathname === n.to || pathname.startsWith(`${n.to}/`));
  const rest = item ? pathname.slice(item.to.length).split("/").filter(Boolean) : [];
  const extra = pathname === "/resources/new" ? ["Register stock"] : rest;
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm md:flex">
      {item ? (
        <>
          <Link to={item.to} className={cn("truncate", extra.length ? "text-muted-foreground hover:text-foreground" : "font-medium")}>{item.label}</Link>
          {extra.map((s) => (
            <span key={s} className="flex min-w-0 items-center gap-1.5">
              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
              {/^[A-Z]+-/.test(s) ? <Mono className="text-foreground">{s}</Mono> : <span className="truncate font-medium">{s}</span>}
            </span>
          ))}
        </>
      ) : <span className="font-medium">HavenMesh</span>}
    </nav>
  );
}

function Notifications() {
  const me = useMe();
  const { data } = useQuery({ ...q.dashboard(), enabled: can(me, "analytics.view") });
  const actions = data?.priorityActions ?? [];
  const critical = actions.filter((a) => a.severity === "critical").length;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Notifications: ${actions.length} priority items`} className="relative">
          <Bell />
          {actions.length > 0 && <span className={cn("absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[0.6rem] font-semibold text-background", critical ? "bg-danger" : "bg-warn")}>{actions.length}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="glass-modal w-80 p-0">
        <p className="border-b border-border px-3 py-2.5 text-sm font-semibold">Needs attention</p>
        <ul className="max-h-80 overflow-y-auto">
          {actions.length === 0 && <li className="px-3 py-6 text-center text-xs text-muted-foreground">Nothing needs attention right now.</li>}
          {actions.map((a) => (
            <li key={a.id} className="border-b border-border/60 last:border-0">
              <ActionLink action={a} className="block px-3 py-2.5 hover:bg-accent">
                <span className="flex items-start gap-2">
                  <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", a.severity === "critical" ? "bg-danger" : "bg-warn")} />
                  <span className="min-w-0"><span className="block text-sm">{a.title}</span><span className="block text-xs text-muted-foreground">{a.detail}</span></span>
                </span>
              </ActionLink>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

export function ActionLink({ action, className, children }: { action: { to: string; facilityId: string | null }; className?: string; children: ReactNode }) {
  if (action.to === "/facilities/$facilityId" && action.facilityId) {
    return <Link to="/facilities/$facilityId" params={{ facilityId: action.facilityId }} className={className}>{children}</Link>;
  }
  const to = action.to === "/allocations" ? "/allocations" : action.to === "/incidents" ? "/incidents" : action.to === "/transfers" ? "/transfers" : action.to === "/utilities" ? "/utilities" : "/facilities";
  return <Link to={to} className={className}>{children}</Link>;
}

function CommandPalette({ open, setOpen }: { open: boolean; setOpen: (o: boolean) => void }) {
  const me = useMe();
  const navigate = useNavigate();
  const { toggle } = useTheme();
  const { data: facilities } = useQuery({ ...q.facilities(), enabled: open });
  const { data: incidents } = useQuery({ ...q.incidents(), enabled: open });
  const go = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  const quick: (NavItem & { action: string })[] = ALL_NAV.filter((n) => n.roles.includes(me.role)).flatMap((n) =>
    n.to === "/allocations" ? [{ ...n, action: "Generate an allocation plan" }]
    : n.to === "/requirements" && me.role !== "INVENTORY_COORDINATOR" ? [{ ...n, action: "Submit a resource requirement" }]
    : n.to === "/incidents" ? [{ ...n, action: "Report an incident" }]
    : n.to === "/handoffs" ? [{ ...n, action: "Record a shift handoff" }]
    : n.to === "/capacity" ? [{ ...n, action: "Find a placement" }] : []);
  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Search pages, facilities, incidents, actions…" />
      <CommandList>
        <CommandEmpty>No matches.</CommandEmpty>
        <CommandGroup heading="Quick actions">
          {quick.map((n) => <CommandItem key={n.action} onSelect={go(() => void navigate({ to: n.to }))}><n.icon />{n.action}</CommandItem>)}
          {["NETWORK_COORDINATOR", "FACILITY_MANAGER", "INVENTORY_COORDINATOR"].includes(me.role) && (
            <CommandItem onSelect={go(() => void navigate({ to: "/resources/new" }))}>Register incoming stock</CommandItem>
          )}
          <CommandItem onSelect={go(toggle)}>Switch light / dark theme</CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Go to">
          {ALL_NAV.filter((n) => n.roles.includes(me.role)).map((n) => <CommandItem key={n.to} onSelect={go(() => void navigate({ to: n.to }))}><n.icon />{n.label}</CommandItem>)}
        </CommandGroup>
        {!!facilities?.length && (
          <CommandGroup heading="Facilities">
            {facilities.map((f) => (
              <CommandItem key={f.facilityId} value={`${f.name} ${f.facilityId}`} onSelect={go(() => void navigate({ to: "/facilities/$facilityId", params: { facilityId: f.facilityId } }))}>
                {f.name}<Mono className="ml-auto">{f.facilityId}</Mono>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {!!incidents?.length && (
          <CommandGroup heading="Incidents">
            {incidents.filter((i) => i.status !== "CLOSED").map((i) => (
              <CommandItem key={i.incidentId} value={`${i.incidentId} ${i.description}`} onSelect={go(() => void navigate({ to: "/incidents" }))}>
                <span className="truncate">{i.description}</span><Mono className="ml-auto shrink-0">{i.incidentId}</Mono>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const me = useMe();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { theme, toggle } = useTheme();
  const online = useOnline();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const { data: orgs } = useQuery(q.organizations());
  const org = orgs?.find((o) => o.organizationId === me.organizationId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const logout = () => {
    signOut();
    qc.clear();
    void navigate({ to: "/login" });
  };
  const reset = () => {
    resetDemoData();
    void qc.invalidateQueries();
    toast.success("Demo data reset to its starting state.");
  };
  const initials = me.name.split(" ").map((p) => p[0]).slice(0, 2).join("");

  return (
    <TooltipProvider delayDuration={200}>
      <div className="flex min-h-dvh">
        <aside className={cn("glass-nav sticky top-0 hidden h-dvh shrink-0 flex-col border-r transition-[width] duration-200 lg:flex", collapsed ? "w-[60px]" : "w-60")}>
          <div className={cn("flex h-14 items-center border-b border-border/70 px-3.5", collapsed && "justify-center px-0")}>
            <Link to="/" aria-label="HavenMesh home"><HavenMeshLogo compact={collapsed} /></Link>
          </div>
          <NavList collapsed={collapsed} />
          <div className="border-t border-border/70 p-2">
            <Button variant="ghost" size="sm" className={cn("w-full justify-start text-muted-foreground", collapsed && "justify-center px-0")} onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
              {collapsed ? <PanelLeftOpen /> : <><PanelLeftClose /> Collapse</>}
            </Button>
          </div>
        </aside>

        <Sheet open={drawer} onOpenChange={setDrawer}>
          <SheetContent side="left" className="flex w-72 flex-col p-0">
            <SheetTitle className="flex h-14 items-center border-b border-border/70 px-4"><HavenMeshLogo /></SheetTitle>
            <NavList collapsed={false} onNavigate={() => setDrawer(false)} />
          </SheetContent>
        </Sheet>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="glass-nav sticky top-0 z-30 flex h-14 items-center gap-2 border-b px-3 sm:px-5">
            <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setDrawer(true)} aria-label="Open navigation"><Menu /></Button>
            <div className="hidden min-w-0 shrink-0 flex-col leading-tight sm:flex">
              <span className="eyebrow">Workspace</span>
              <span className="max-w-44 truncate text-sm font-medium">{org?.name ?? (me.role === "PLATFORM_ADMIN" ? "HavenMesh platform" : "—")}</span>
            </div>
            <span className="mx-2 hidden h-6 w-px bg-border md:block" />
            <Breadcrumbs />
            <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
              {DEMO_MODE && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-warn/45 bg-warn/10 px-2 py-1 text-[0.65rem] font-semibold tracking-wider text-warn" title="Running on labelled demonstration data in this browser. Not connected to the AWS backend.">
                  <FlaskConical className="size-3" /> DEMO<span className="hidden sm:inline"> MODE</span>
                </span>
              )}
              {!online && <span className="inline-flex items-center gap-1 rounded-full border border-danger/45 bg-danger/10 px-2 py-1 text-[0.65rem] font-semibold text-danger"><WifiOff className="size-3" /> Offline</span>}
              <button type="button" onClick={() => setPalette(true)} className="hidden h-8 items-center gap-2 rounded-md border border-input bg-background/40 px-2.5 text-xs text-muted-foreground transition-colors hover:bg-accent md:inline-flex xl:w-56">
                <Search className="size-3.5 shrink-0" /><span className="hidden truncate xl:inline">Search or jump to…</span><kbd className="mono-ref ml-auto shrink-0 whitespace-nowrap rounded border border-border px-1">Ctrl K</kbd>
              </button>
              <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setPalette(true)} aria-label="Search"><Search /></Button>
              <Mono className="hidden px-1 xl:inline" >{new Date().toISOString().slice(0, 10)} UTC</Mono>
              <Notifications />
              <Button variant="ghost" size="icon" onClick={toggle} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}>{theme === "dark" ? <Sun /> : <Moon />}</Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" aria-label="Profile menu" className="grid size-8 place-items-center rounded-full border border-primary/40 bg-primary/15 text-xs font-semibold">{initials}</button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="glass-modal w-60">
                  <DropdownMenuLabel className="space-y-1">
                    <span className="block truncate text-sm">{me.name}</span>
                    <span className="block truncate text-xs font-normal text-muted-foreground">{me.email}</span>
                    <StatusBadge value="ACTIVE" tone="info" label={ROLE_LABEL[me.role]} />
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {DEMO_MODE && <DropdownMenuItem onSelect={reset}><RotateCcw /> Reset demo data</DropdownMenuItem>}
                  <DropdownMenuItem onSelect={logout}><LogOut /> Sign out</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>
          <main className="hm-rise mx-auto w-full max-w-[1600px] flex-1 px-3 py-5 sm:px-5 sm:py-6 lg:px-8">{children}</main>
        </div>
        <CommandPalette open={palette} setOpen={setPalette} />
      </div>
    </TooltipProvider>
  );
}
