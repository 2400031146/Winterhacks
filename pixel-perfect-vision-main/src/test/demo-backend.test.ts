import { beforeEach, describe, expect, it } from "vitest";
import { availableBeds } from "@/domain/capacity";
import { ApiError } from "@/domain/errors";
import { demoApi as api, resetDemoData } from "@/services/mock/demo-backend";
import { setSession } from "@/services/session";

const as = (userId: string) => setSession({ mode: "demo", userId, email: "", idToken: null, accessToken: null, expiresAt: null });
const codeOf = async (p: Promise<unknown>) => p.then(() => "OK", (e: unknown) => (e instanceof ApiError ? e.code : "OTHER"));
const key = () => crypto.randomUUID();

beforeEach(() => {
  resetDemoData();
  as("USR-COORD");
});

describe("atomic capacity reservation", () => {
  it("two coordinators reserving all remaining places: exactly one succeeds", async () => {
    const before = await api.getFacility("FAC-0001");
    const all = availableBeds(before.capacity);
    const results = await Promise.all([
      codeOf(api.reserveCapacity("FAC-0001", { count: all, caseRef: "CASE-AAAA", idempotencyKey: key() })),
      codeOf(api.reserveCapacity("FAC-0001", { count: all, caseRef: "CASE-BBBB", idempotencyKey: key() })),
    ]);
    expect(results.sort()).toEqual(["INSUFFICIENT_CAPACITY", "OK"]);
    const after = await api.getFacility("FAC-0001");
    expect(availableBeds(after.capacity)).toBe(0);
    expect(after.capacity.reserved).toBe(before.capacity.reserved + all);
  });
  it("a repeated request with the same idempotency key has one effect", async () => {
    const k = key();
    const a = await api.reserveCapacity("FAC-0001", { count: 2, caseRef: "CASE-IDEM", idempotencyKey: k });
    const b = await api.reserveCapacity("FAC-0001", { count: 2, caseRef: "CASE-IDEM", idempotencyKey: k });
    expect(b.reservationId).toBe(a.reservationId);
    expect((await api.getFacility("FAC-0001")).capacity.reserved).toBe(6);
  });
  it("refuses a facility that is not operational", async () => {
    expect(await codeOf(api.reserveCapacity("FAC-0003", { count: 1, caseRef: "CASE-CCCC", idempotencyKey: key() }))).toBe("FACILITY_NOT_OPERATIONAL");
  });
});

describe("allocation preview and commit", () => {
  it("preview changes nothing", async () => {
    const before = JSON.stringify(await api.listLots());
    await api.previewAllocation();
    expect(JSON.stringify(await api.listLots())).toBe(before);
  });
  it("two commits of the same plan: one wins, the other is rejected as stale, stock is reserved once", async () => {
    const plan = await api.previewAllocation();
    const results = await Promise.all([
      codeOf(api.commitAllocation({ planId: plan.planId, matches: plan.matches, idempotencyKey: key() })),
      codeOf(api.commitAllocation({ planId: plan.planId, matches: plan.matches, idempotencyKey: key() })),
    ]);
    expect(results.sort()).toEqual(["OK", "STALE_VERSION"]);
    const lots = await api.listLots();
    for (const l of lots) {
      expect(l.availableQuantity).toBeGreaterThanOrEqual(0);
      expect(l.availableQuantity + l.reservedQuantity + l.allocatedQuantity).toBe(l.totalQuantity);
    }
    const blanket = lots.find((l) => l.facilityId === "FAC-0001" && l.resourceName === "Blankets");
    expect(blanket?.reservedQuantity).toBe(30);
  });
});

describe("transfer receipt", () => {
  it("cannot be received before it is in transit, and only once", async () => {
    const rcv = { received: { "LOT-0008": 10 }, note: "", idempotencyKey: key() };
    expect(await codeOf(api.receiveTransfer("TRF-0002", rcv))).toBe("INVALID_STATE_TRANSITION");
    as("USR-VOLUNTEER");
    await api.acceptTransferTask("TRF-0002");
    await api.updateTransferStatus("TRF-0002", { status: "PICKED_UP", idempotencyKey: key() });
    await api.updateTransferStatus("TRF-0002", { status: "IN_TRANSIT", idempotencyKey: key() });
    expect(await codeOf(api.receiveTransfer("TRF-0002", rcv))).toBe("FORBIDDEN"); // volunteers do not confirm receipt
    as("USR-MANAGER2");
    const done = await api.receiveTransfer("TRF-0002", rcv);
    expect(done.status).toBe("RECEIVED");
    expect(await codeOf(api.receiveTransfer("TRF-0002", { ...rcv, idempotencyKey: key() }))).toBe("TRANSFER_ALREADY_RECEIVED");
    const req = (await api.listRequirements()).find((r) => r.requirementId === "REQ-0009");
    expect(req).toMatchObject({ status: "FULFILLED", remainingQuantity: 0, pledgedQuantity: 0 });
  });
});

describe("access control", () => {
  it("keeps organizations apart", async () => {
    as("USR-RCOORD");
    expect((await api.listFacilities()).map((f) => f.facilityId)).toEqual(["FAC-0004"]);
    expect(await codeOf(api.getFacility("FAC-0001"))).toBe("FORBIDDEN");
  });
  it("limits facility managers to assigned facilities and blocks role-restricted actions", async () => {
    as("USR-MANAGER");
    expect((await api.listFacilities()).map((f) => f.facilityId)).toEqual(["FAC-0003"]);
    expect(await codeOf(api.previewAllocation())).toBe("FORBIDDEN");
    as("USR-VOLUNTEER");
    expect(await codeOf(api.createFacility({ name: "X shelter", facilityType: "NIGHT_SHELTER", organizationId: "ORG-NLA", address: "a", city: "b", lat: 1, lng: 1, totalBeds: 5, accessibility: [], amenities: [], schedule: "", managerId: null }))).toBe("FORBIDDEN");
  });
});

describe("incidents and handoffs", () => {
  it("needs resolution notes, and the resolver cannot verify their own work", async () => {
    as("USR-MAINTENANCE");
    expect(await codeOf(api.updateIncident("INC-0001", { status: "RESOLVED" }))).toBe("VALIDATION_ERROR");
    await api.updateIncident("INC-0001", { status: "RESOLVED", resolutionNotes: "Tanker connected; line flushed." });
    expect(await codeOf(api.updateIncident("INC-0001", { status: "VERIFIED" }))).toBe("FORBIDDEN");
    as("USR-MANAGER");
    expect((await api.updateIncident("INC-0001", { status: "VERIFIED" })).status).toBe("VERIFIED");
  });
  it("a handoff is acknowledged by incoming staff, not its author", async () => {
    as("USR-MANAGER");
    expect(await codeOf(api.acknowledgeHandoff("HND-0002"))).toBe("FORBIDDEN");
    as("USR-INVENTORY");
    expect((await api.acknowledgeHandoff("HND-0002")).status).toBe("ACKNOWLEDGED");
  });
});

describe("utilities", () => {
  it("treats a missing report as unknown, never operational", async () => {
    const u = await api.listUtilities();
    expect(u.find((x) => x.facilityId === "FAC-0003" && x.utilityType === "KITCHEN")?.status).toBe("UNKNOWN");
    expect(u.find((x) => x.facilityId === "FAC-0003" && x.utilityType === "ELECTRICITY")?.stale).toBe(true);
  });
});
