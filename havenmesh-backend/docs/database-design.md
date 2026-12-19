# DynamoDB design

## Table

One on-demand table, configured as `DYNAMODB_TABLE_NAME`. Records use stable domain identifiers; values remain the frontend's JSON shape. All timestamps are UTC ISO-8601 strings.

| Key | Value | Access pattern |
|---|---|---|
| `PK` | `ENTITY#{type}#{id}` | Strongly consistent lookup for a known domain ID |
| `SK` | `RECORD` | One current item for each domain entity |
| `GSI1PK` | `ORG#{organizationId}` | Organization partition; `_platform` for platform-only records |
| `GSI1SK` | `{type}#{timestamp}#{id}` | Recent entities by organization and type |
| `GSI2PK` | `TYPE#{type}` | Platform-wide listing by entity type |
| `GSI2SK` | `{timestamp}#{id}` | Stable order for the type listing |
| `GSI3PK` | `FACILITY#{facilityId}` | Facility event, stock, incident, handoff and shift lookups |
| `GSI3SK` | `{type}#{timestamp}#{id}` | Type and time within a facility |

## Query patterns

| API read/write | Query design |
|---|---|
| Current user, facility, lot, requirement, incident, transfer | Direct `PK`/`SK` get |
| Organization records and its facilities/requirements/transfers | `GSI1` organization partition with type prefix filter |
| Platform-wide organizations, users, allocations, audit events | `GSI2` entity type partition |
| Facility occupancy history, inventory, incidents, utilities, handoffs, shifts | `GSI3` facility partition with type prefix filter |
| Inventory lot stock history | `GSI3` facility partition, then filter history by `lotId` |
| Network dashboard and readiness | Query organization records, then aggregate in the application |
| Idempotency | Direct lookup of a SHA-256-derived actor/key identifier |

## Consistency and scope

`version` is used for compare-and-swap writes on facility capacity and versioned inventory/workflow entities. Organization and facility scope is checked in route dependencies after reads. The indexes are deliberately denormalized to keep the UI's common read patterns queryable without a table scan. DynamoDB GSIs are eventually consistent; direct ID reads use consistent reads.

Capacity changes, allocation commits, transfer stock reservation/release, and transfer receipt use `TransactWriteItems` with version conditions. The idempotency ledger is written separately from the business transaction; its `RUNNING` marker blocks duplicate concurrent requests, but a process crash can leave the key pending until an operator removes the record. DynamoDB Local race tests remain required before production use.

