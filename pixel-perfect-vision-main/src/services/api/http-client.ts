import { ApiError } from "@/domain/errors";
import { getSession, setSession } from "../session";
import type { HavenApi } from "./contract";

/** Live implementation: FastAPI behind API Gateway. Never falls back to demo data. */
const BASE = (import.meta.env["VITE_API_BASE_URL"] as string | undefined)?.replace(/\/$/, "") ?? "";

async function req<T>(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
  const s = getSession();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  // The backend bootstraps a user's organization from Cognito custom attributes,
  // which are present in the ID token. Keep the access token as a fallback.
  const bearer = s?.idToken ?? s?.accessToken;
  if (bearer) headers["Authorization"] = `Bearer ${bearer}`;
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  let res: Response;
  try {
    res = await fetch(`${BASE}/api/v1${path}`, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "HavenMesh could not reach the server. Check your connection and try again.");
  }
  if (res.status === 401) {
    setSession(null);
    throw new ApiError(401, "UNAUTHENTICATED", "Your session has ended. Sign in again.");
  }
  if (!res.ok) {
    let code = "INTERNAL_ERROR";
    let message = "The server could not complete this request.";
    let details: Record<string, unknown> | undefined;
    try {
      const j = (await res.json()) as { error?: { code?: string; message?: string; details?: Record<string, unknown> } };
      code = j.error?.code ?? code;
      message = j.error?.message ?? message;
      details = j.error?.details;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, code, message, details);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}
const get = <T,>(p: string) => req<T>("GET", p);
const qs = (o: object) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== null && v !== undefined) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const httpApi: HavenApi = {
  mode: "live",
  me: () => get("/me"),
  completeOnboarding: (b) => req("PATCH", "/me", b),
  updateStaff: (id, b) => req("PATCH", `/staff/${id}`, b),
  listOrganizations: () => get("/organizations"),
  createOrganization: (b) => req("POST", "/organizations", b),
  setOrganizationStatus: (id, status) => req("PATCH", `/organizations/${id}`, { status }),
  updateWinterThresholds: (id, winterThresholds) => req("PATCH", `/organizations/${id}`, { winterThresholds }),
  listFacilities: () => get("/facilities"),
  getFacility: (id) => get(`/facilities/${id}`),
  createFacility: (b) => req("POST", "/facilities", b),
  updateFacilityStatus: (id, b) => req("PATCH", `/facilities/${id}/status`, b),
  listOccupancyEvents: (id) => get(`/facilities/${id}/occupancy-events`),
  postOccupancyEvent: (id, { idempotencyKey, ...b }) => req("POST", `/facilities/${id}/occupancy-events`, b, idempotencyKey),
  reserveCapacity: (id, { idempotencyKey, ...b }) => req("POST", `/facilities/${id}/capacity/reservations`, b, idempotencyKey),
  listReservations: () => get("/reservations"),
  resolveReservation: (id, action) => req("POST", `/reservations/${id}/${action === "CANCEL" ? "cancel" : "convert"}`),
  recommendPlacement: (b) => req("POST", "/placements/recommendations", b),
  catalogue: () => get("/resources/catalogue"),
  listLots: () => get("/inventory/lots"),
  createLot: (b) => req("POST", "/inventory/lots", b),
  updateLot: (id, b) => req("PATCH", `/inventory/lots/${id}`, b),
  listRequirements: () => get("/requirements"),
  createRequirement: (b) => req("POST", "/requirements", b),
  cancelRequirement: (id) => req("PATCH", `/requirements/${id}`, { status: "CANCELLED" }),
  previewAllocation: () => req("POST", "/allocations/preview", {}),
  commitAllocation: ({ idempotencyKey, ...b }) => req("POST", "/allocations/commit", b, idempotencyKey),
  listAllocations: () => get("/allocations"),
  listTransfers: () => get("/transfers"),
  createTransfer: (b) => req("POST", "/transfers", b),
  updateTransferStatus: (id, { idempotencyKey, ...b }) => req("PATCH", `/transfers/${id}/status`, b, idempotencyKey),
  assignVolunteer: (id, userId) => req("PATCH", `/transfers/${id}/assignment`, { userId }),
  acceptTransferTask: (id) => req("POST", `/transfers/${id}/accept`),
  receiveTransfer: (id, { idempotencyKey, ...b }) => req("POST", `/transfers/${id}/receive`, b, idempotencyKey),
  listUtilities: () => get("/utilities"),
  reportUtility: (id, b) => req("POST", `/facilities/${id}/utilities/reports`, b),
  listIncidents: () => get("/incidents"),
  createIncident: (b) => req("POST", "/incidents", b),
  updateIncident: (id, { idempotencyKey, ...b }) => req("PATCH", `/incidents/${id}`, b, idempotencyKey),
  listHandoffs: () => get("/handoffs"),
  createHandoff: (b) => req("POST", "/handoffs", b),
  acknowledgeHandoff: (id) => req("POST", `/handoffs/${id}/acknowledge`),
  listStaff: () => get("/staff"),
  listShifts: () => get("/shifts"),
  listAudit: () => get("/audit-events"),
  dashboard: () => get("/dashboard/network"),
  analytics: (f) => get(`/analytics/overview${qs(f)}`),
  winterReadiness: () => get("/analytics/winter-readiness"),
};
