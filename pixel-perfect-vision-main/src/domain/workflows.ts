import { conflict } from "./errors";
import type { IncidentStatus, TransferStatus } from "./types";

export const TRANSFER_TRANSITIONS: Record<TransferStatus, TransferStatus[]> = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["APPROVED", "CANCELLED"],
  APPROVED: ["RESERVED", "CANCELLED"],
  RESERVED: ["PICKED_UP", "CANCELLED"],
  PICKED_UP: ["IN_TRANSIT", "FAILED"],
  IN_TRANSIT: ["RECEIVED", "PARTIALLY_RECEIVED", "FAILED"],
  RECEIVED: [],
  PARTIALLY_RECEIVED: [],
  FAILED: [],
  CANCELLED: [],
};
export const TRANSFER_FLOW: TransferStatus[] = ["DRAFT", "SUBMITTED", "APPROVED", "RESERVED", "PICKED_UP", "IN_TRANSIT", "RECEIVED"];

export const INCIDENT_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  OPEN: ["ACKNOWLEDGED"],
  ACKNOWLEDGED: ["ASSIGNED"],
  ASSIGNED: ["IN_PROGRESS"],
  IN_PROGRESS: ["RESOLVED"],
  RESOLVED: ["VERIFIED", "IN_PROGRESS"],
  VERIFIED: ["CLOSED"],
  CLOSED: [],
};

export function assertTransferTransition(from: TransferStatus, to: TransferStatus): void {
  if (from === "RECEIVED" || from === "PARTIALLY_RECEIVED") {
    throw conflict("TRANSFER_ALREADY_RECEIVED", "This transfer has already been confirmed as received.");
  }
  if (!TRANSFER_TRANSITIONS[from].includes(to)) {
    throw conflict("INVALID_STATE_TRANSITION", `A transfer cannot move from ${from} to ${to}.`, { from, to });
  }
}

export function assertIncidentTransition(from: IncidentStatus, to: IncidentStatus): void {
  if (!INCIDENT_TRANSITIONS[from].includes(to)) {
    throw conflict("INVALID_STATE_TRANSITION", `An incident cannot move from ${from} to ${to}.`, { from, to });
  }
}

export const isIncidentOpen = (s: IncidentStatus) => s !== "CLOSED" && s !== "VERIFIED" && s !== "RESOLVED";
export const isTransferActive = (s: TransferStatus) => !["RECEIVED", "PARTIALLY_RECEIVED", "FAILED", "CANCELLED"].includes(s);
