# HavenMesh API contract inventory

Source inspected: `src/services/api/contract.ts`, `src/services/api/http-client.ts`, `src/services/auth.ts`, `src/domain/types.ts`, `src/domain/permissions.ts`, `src/domain/capacity.ts`, `src/domain/workflows.ts`, and `src/services/mock/demo-backend.ts` in `pixel-perfect-vision-main.zip`.

Base path is `/api/v1`. The HTTP client sends `Authorization: Bearer <Cognito ID token>` and sends `Idempotency-Key` on capacity events, capacity reservations, allocation commits, transfer status changes, transfer receipt and incident patches that carry an idempotency key. `ApiError` expects non-success responses shaped as `{ "error": { "code", "message", "details?" } }`; this backend preserves that envelope.

| # | HavenApi operation | Method and path | Request | Response | Access / important rule |
|---:|---|---|---|---|---|
| 1 | `me` | `GET /me` | — | `User` | Authenticated user profile |
| 2 | `completeOnboarding` | `PATCH /me` | `requestedRole`, `requestedFacilityIds`, `responsibilities` | `User` | Records a request; does not grant the requested role |
| 3 | `updateStaff` | `PATCH /staff/{userId}` | `role`, `facilityIds` | `User` | `staff.manage`; organization and role elevation checks |
| 4 | `listOrganizations` | `GET /organizations` | — | `Organization[]` | Own organization or platform admin |
| 5 | `createOrganization` | `POST /organizations` | `name`, `type`, `contact` | `Organization` | `org.manage`; starts `PENDING` |
| 6 | `setOrganizationStatus` | `PATCH /organizations/{id}` | `status` | `Organization` | `org.manage` |
| 7 | `updateWinterThresholds` | `PATCH /organizations/{id}` | `winterThresholds` map | `Organization` | `thresholds.update`; non-negative whole-number values |
| 8 | `listFacilities` | `GET /facilities` | — | `Facility[]` | Organization/facility scoped |
| 9 | `getFacility` | `GET /facilities/{id}` | — | `Facility` | Assigned facility or network coordinator |
| 10 | `createFacility` | `POST /facilities` | `FacilityInput` | `Facility` | Active organization, valid capacity and coordinates |
| 11 | `updateFacilityStatus` | `PATCH /facilities/{id}/status` | `status`, `acceptingPlacements`, `version` | `Facility` | Compare-and-swap version |
| 12 | `listOccupancyEvents` | `GET /facilities/{id}/occupancy-events` | — | `OccupancyEvent[]` | Facility scoped |
| 13 | `postOccupancyEvent` | `POST /facilities/{id}/occupancy-events` | `type`, `count`, `caseRef` | `Facility` | Idempotent; capacity invariant and version check |
| 14 | `reserveCapacity` | `POST /facilities/{id}/capacity/reservations` | `count`, anonymous `caseRef`, optional `expectedVersion` | `Reservation` | Idempotent; prevents duplicate active case references |
| 15 | `listReservations` | `GET /reservations` | — | `Reservation[]` | Scoped to visible facilities |
| 16 | `resolveReservation` | `POST /reservations/{id}/cancel` or `/convert` | — | `Reservation` | Active capacity reservation only |
| 17 | `recommendPlacement` | `POST /placements/recommendations` | `PlacementRequest` | `PlacementResult` | Recommendation only; it never places a person automatically |
| 18 | `catalogue` | `GET /resources/catalogue` | — | `{categories, resources}` | Complete frontend resource identifiers, units and tracking types |
| 19 | `listLots` | `GET /inventory/lots` | — | `InventoryLot[]` | Visible facilities only |
| 20 | `createLot` | `POST /inventory/lots` | `LotInput` | `InventoryLot` | Catalogue-bound stock; correction source needs `inventory.correct` |
| 21 | `updateLot` | `PATCH /inventory/lots/{id}` | `version`, correction or condition fields | `InventoryLot` | Compare-and-swap; correction cannot undercut reservations |
| + | Inventory history extension | `GET /inventory/lots/{id}/history` | — | History events | Facility scoped; additive route beyond the current `HavenApi` interface |
| 22 | `listRequirements` | `GET /requirements` | — | `Requirement[]` | Visible facilities only |
| 23 | `createRequirement` | `POST /requirements` | `RequirementInput` | `Requirement` | Positive quantity; future `neededBy` |
| 24 | `cancelRequirement` | `PATCH /requirements/{id}` | `{status:"CANCELLED"}` | `Requirement` | Rejects fulfilled, closed or pledged shortages |
| 25 | `previewAllocation` | `POST /allocations/preview` | `{}` | `AllocationPlan` | Explainable, deterministic best-first score; no stock movement |
| 26 | `commitAllocation` | `POST /allocations/commit` | `planId`, `matches` | `Allocation` | Rechecks versions, stock, and shortage quantities; idempotent |
| 27 | `listAllocations` | `GET /allocations` | — | `Allocation[]` | Organization scoped |
| 28 | `listTransfers` | `GET /transfers` | — | `Transfer[]` | Volunteers see assigned transfers; staff see visible endpoints |
| 29 | `createTransfer` | `POST /transfers` | `TransferInput` | `Transfer` | Same organization; source lots and destination requirements checked |
| 30 | `updateTransferStatus` | `PATCH /transfers/{id}/status` | `status` | `Transfer` | Exact `DRAFT` → `SUBMITTED` → `APPROVED` → `RESERVED` → `PICKED_UP` → `IN_TRANSIT` lifecycle; terminal states reject transitions |
| 31 | `assignVolunteer` | `PATCH /transfers/{id}/assignment` | `userId` | `Transfer` | Same-organization field volunteer |
| 32 | `acceptTransferTask` | `POST /transfers/{id}/accept` | — | `Transfer` | Only the assigned volunteer |
| 33 | `receiveTransfer` | `POST /transfers/{id}/receive` | `received` counts by source lot and `note` | `Transfer` | Receiving facility only; discrepancy note on partial receipt |
| 34 | `listUtilities` | `GET /utilities` | — | `UtilityState[]` | Missing report returns `UNKNOWN`, not assumed operational |
| 35 | `reportUtility` | `POST /facilities/{id}/utilities/reports` | `utilityType`, `status`, `notes`, `incidentId` | `UtilityState` | `UNKNOWN` cannot be reported as a verification |
| 36 | `listIncidents` | `GET /incidents` | — | `Incident[]` | Visible facilities only |
| 37 | `createIncident` | `POST /incidents` | `IncidentInput` | `Incident` | Description length and facility access checked |
| 38 | `updateIncident` | `PATCH /incidents/{id}` | `IncidentPatch` | `Incident` | Defined transition flow, assignment and resolution checks |
| 39 | `listHandoffs` | `GET /handoffs` | — | `Handoff[]` | Visible facilities only |
| 40 | `createHandoff` | `POST /handoffs` | `HandoffInput` | `Handoff` | Linked incidents/transfers must involve this facility |
| 41 | `acknowledgeHandoff` | `POST /handoffs/{id}/acknowledge` | — | `Handoff` | Incoming staff only; creator cannot acknowledge own handoff |
| 42 | `listStaff` | `GET /staff` | — | `User[]` | `staff.view` |
| 43 | `listShifts` | `GET /shifts` | — | `Shift[]` | Visible facilities only |
| 44 | `listAudit` | `GET /audit-events` | — | `AuditEvent[]` | `audit.view`; no personal data in audit payload |
| 45 | `dashboard` | `GET /dashboard/network` | — | `NetworkDashboard` | Calculated from persisted records |
| 46 | `analytics` | `GET /analytics/overview` | Query: `days`, `organizationId`, `facilityId`, `category` | `Analytics` | `analytics.view`; organization isolation enforced |
| 47 | `winterReadiness` | `GET /analytics/winter-readiness` | — | `FacilityReadiness[]` | Organization-configured thresholds and persisted utility/incident data |

`/api/v1/dev/sessions` is an additional local-only helper, not a `HavenApi` operation. It accepts a seeded `userId` and returns a short-lived signed bearer token. It cannot accept a role. It is rejected in production configuration.

