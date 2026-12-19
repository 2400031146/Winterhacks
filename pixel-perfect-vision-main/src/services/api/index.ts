import { demoApi } from "../mock/demo-backend";
import type { HavenApi } from "./contract";
import { httpApi } from "./http-client";

/**
 * Live mode is selected only by configuration (VITE_API_BASE_URL).
 * There is no runtime fallback: a failing live API surfaces as an error, never as demo data.
 */
export const DEMO_MODE = !import.meta.env["VITE_API_BASE_URL"];
export const api: HavenApi = DEMO_MODE ? demoApi : httpApi;
export const newIdempotencyKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `k-${Date.now()}-${Math.round(performance.now() * 1000)}`;
export type * from "./contract";
