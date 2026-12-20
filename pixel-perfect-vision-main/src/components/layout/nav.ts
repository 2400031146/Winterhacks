import {
  Activity, ArrowLeftRight, BarChart3, BedDouble, Boxes, Building2, ClipboardCheck, ClipboardList, Droplets, GitBranch,
  LayoutDashboard, PackageSearch, Settings, Snowflake, Truck, Users, Wrench, type LucideIcon,
} from "lucide-react";
import type { Role } from "@/domain/types";
import type { FileRouteTypes } from "@/routeTree.gen";

export interface NavItem {
  to: FileRouteTypes["to"];
  label: string;
  icon: LucideIcon;
  roles: Role[];
}
const PA: Role = "PLATFORM_ADMIN", NC: Role = "NETWORK_COORDINATOR", FM: Role = "FACILITY_MANAGER", IC: Role = "INVENTORY_COORDINATOR", FV: Role = "FIELD_VOLUNTEER", MS: Role = "MAINTENANCE_STAFF";

export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Network",
    items: [
      { to: "/network/dashboard", label: "Network overview", icon: LayoutDashboard, roles: [PA, NC, FM] },
      { to: "/facilities", label: "Facilities", icon: Building2, roles: [PA, NC, FM, IC, MS] },
      { to: "/capacity", label: "Capacity and placement", icon: BedDouble, roles: [NC, FM] },
    ],
  },
  {
    label: "Resources",
    items: [
      { to: "/resources", label: "Resource intelligence", icon: PackageSearch, roles: [NC, FM, IC] },
      { to: "/inventory", label: "Inventory", icon: Boxes, roles: [NC, FM, IC] },
      { to: "/requirements", label: "Requests and shortages", icon: ClipboardList, roles: [NC, FM, IC] },
      { to: "/allocations", label: "Allocations", icon: GitBranch, roles: [NC] },
      { to: "/transfers", label: "Transfers", icon: ArrowLeftRight, roles: [NC, FM, IC] },
    ],
  },
  {
    label: "Field",
    items: [
      { to: "/volunteer/dashboard", label: "My day", icon: Activity, roles: [FV] },
      { to: "/volunteer/tasks", label: "My tasks", icon: ClipboardCheck, roles: [FV] },
      { to: "/volunteer/transfers", label: "My transfers", icon: Truck, roles: [FV] },
    ],
  },
  {
    label: "Maintenance",
    items: [
      { to: "/incidents", label: "Incidents and maintenance", icon: Wrench, roles: [MS] },
      { to: "/utilities", label: "Utilities", icon: Droplets, roles: [MS] },
      { to: "/handoffs", label: "Shift handoffs", icon: ClipboardCheck, roles: [MS] },
    ],
  },
  {
    label: "Operations",
    items: [
      { to: "/utilities", label: "Utilities", icon: Droplets, roles: [NC, FM] },
      { to: "/incidents", label: "Incidents and maintenance", icon: Wrench, roles: [NC, FM, IC, FV] },
      { to: "/handoffs", label: "Shift handoffs", icon: ClipboardCheck, roles: [NC, FM, IC] },
      { to: "/staff", label: "Staff and shifts", icon: Users, roles: [PA, NC, FM] },
    ],
  },
  {
    label: "Insight",
    items: [
      { to: "/analytics", label: "Analytics", icon: BarChart3, roles: [PA, NC, FM] },
      { to: "/winter-readiness", label: "Winter readiness", icon: Snowflake, roles: [NC, FM] },
      { to: "/admin", label: "Administration", icon: Settings, roles: [PA, NC] },
    ],
  },
];
export const ALL_NAV = NAV_GROUPS.flatMap((g) => g.items);
export const navFor = (role: Role) => NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => i.roles.includes(role)) })).filter((g) => g.items.length);
