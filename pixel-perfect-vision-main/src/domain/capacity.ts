import { conflict, invalid } from "./errors";
import type { Capacity, FacilityStatus, OccupancyEventType } from "./types";

/** AVAILABLE = TOTAL - OCCUPIED - RESERVED - OUT_OF_SERVICE */
export function availableBeds(c: Capacity): number {
  return c.total - c.occupied - c.reserved - c.outOfService;
}

export function assertCapacityInvariant(c: Capacity): void {
  const values = [c.total, c.occupied, c.reserved, c.outOfService];
  if (values.some((v) => !Number.isInteger(v) || v < 0)) throw invalid("Capacity values must be whole numbers of zero or more.");
  if (availableBeds(c) < 0) throw conflict("INSUFFICIENT_CAPACITY", "This change would make available capacity negative.");
}

/** Pure transition: returns the next capacity or throws. Never mutates its input. */
export function applyOccupancyEvent(c: Capacity, type: OccupancyEventType, count: number): Capacity {
  if (!Number.isInteger(count) || count < 0 || (count === 0 && type !== "ADJUST_TOTAL")) {
    throw invalid("Count must be a whole number greater than zero.");
  }
  const free = availableBeds(c);
  const short = (what: string) =>
    conflict("INSUFFICIENT_CAPACITY", `${what} needs ${count} places but only ${free} are available.`, { available: free, requested: count });
  let next: Capacity;
  switch (type) {
    case "ADMISSION":
      if (count > free) throw short("Admission");
      next = { ...c, occupied: c.occupied + count };
      break;
    case "DEPARTURE":
      if (count > c.occupied) throw invalid(`Only ${c.occupied} places are occupied.`);
      next = { ...c, occupied: c.occupied - count };
      break;
    case "BEDS_OUT_OF_SERVICE":
      if (count > free) throw short("Taking beds out of service");
      next = { ...c, outOfService: c.outOfService + count };
      break;
    case "BEDS_RESTORED":
      if (count > c.outOfService) throw invalid(`Only ${c.outOfService} beds are out of service.`);
      next = { ...c, outOfService: c.outOfService - count };
      break;
    case "ADJUST_TOTAL":
      if (count < c.occupied + c.reserved + c.outOfService) {
        throw conflict("INSUFFICIENT_CAPACITY", "Total beds cannot be lower than occupied, reserved and out-of-service beds combined.");
      }
      next = { ...c, total: count };
      break;
    case "RESERVATION":
      if (count > free) throw short("Reservation");
      next = { ...c, reserved: c.reserved + count };
      break;
    case "RESERVATION_CANCELLED":
      if (count > c.reserved) throw invalid(`Only ${c.reserved} places are reserved.`);
      next = { ...c, reserved: c.reserved - count };
      break;
    case "RESERVATION_CONVERTED":
      if (count > c.reserved) throw invalid(`Only ${c.reserved} places are reserved.`);
      next = { ...c, reserved: c.reserved - count, occupied: c.occupied + count };
      break;
  }
  assertCapacityInvariant(next);
  return next;
}

/** FULL is derived from capacity; other statuses are set by staff and left alone. */
export function reconcileStatus(status: FacilityStatus, c: Capacity): FacilityStatus {
  const free = availableBeds(c);
  if (status === "OPERATIONAL" && free === 0) return "FULL";
  if (status === "FULL" && free > 0) return "OPERATIONAL";
  return status;
}
