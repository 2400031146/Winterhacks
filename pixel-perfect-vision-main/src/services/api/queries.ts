import { queryOptions } from "@tanstack/react-query";
import type { AnalyticsFilters } from "@/domain/analytics";
import { api } from "./index";

const STALE = 15_000;
export const q = {
  me: () => queryOptions({ queryKey: ["me"], queryFn: () => api.me(), staleTime: 60_000 }),
  organizations: () => queryOptions({ queryKey: ["organizations"], queryFn: () => api.listOrganizations(), staleTime: STALE }),
  facilities: () => queryOptions({ queryKey: ["facilities"], queryFn: () => api.listFacilities(), staleTime: STALE }),
  facility: (id: string) => queryOptions({ queryKey: ["facilities", id], queryFn: () => api.getFacility(id), staleTime: STALE }),
  occupancy: (id: string) => queryOptions({ queryKey: ["facilities", id, "occupancy"], queryFn: () => api.listOccupancyEvents(id), staleTime: STALE }),
  reservations: () => queryOptions({ queryKey: ["reservations"], queryFn: () => api.listReservations(), staleTime: STALE }),
  catalogue: () => queryOptions({ queryKey: ["catalogue"], queryFn: () => api.catalogue(), staleTime: Infinity }),
  lots: () => queryOptions({ queryKey: ["lots"], queryFn: () => api.listLots(), staleTime: STALE }),
  requirements: () => queryOptions({ queryKey: ["requirements"], queryFn: () => api.listRequirements(), staleTime: STALE }),
  allocations: () => queryOptions({ queryKey: ["allocations"], queryFn: () => api.listAllocations(), staleTime: STALE }),
  transfers: () => queryOptions({ queryKey: ["transfers"], queryFn: () => api.listTransfers(), staleTime: STALE }),
  utilities: () => queryOptions({ queryKey: ["utilities"], queryFn: () => api.listUtilities(), staleTime: STALE }),
  incidents: () => queryOptions({ queryKey: ["incidents"], queryFn: () => api.listIncidents(), staleTime: STALE }),
  handoffs: () => queryOptions({ queryKey: ["handoffs"], queryFn: () => api.listHandoffs(), staleTime: STALE }),
  staff: () => queryOptions({ queryKey: ["staff"], queryFn: () => api.listStaff(), staleTime: STALE }),
  shifts: () => queryOptions({ queryKey: ["shifts"], queryFn: () => api.listShifts(), staleTime: STALE }),
  audit: () => queryOptions({ queryKey: ["audit"], queryFn: () => api.listAudit(), staleTime: STALE }),
  dashboard: () => queryOptions({ queryKey: ["dashboard"], queryFn: () => api.dashboard(), staleTime: STALE }),
  analytics: (f: AnalyticsFilters) => queryOptions({ queryKey: ["analytics", f], queryFn: () => api.analytics(f), staleTime: STALE }),
  readiness: () => queryOptions({ queryKey: ["readiness"], queryFn: () => api.winterReadiness(), staleTime: STALE }),
};
