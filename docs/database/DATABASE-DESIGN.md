# Database design

How VIE's databases work. The full list of tables, columns and indexes is in [section 12 of the specification](../../VIE-MASTER-SPECIFICATION.md#12-database).

**Status:** the tables of M1, M2, templates and the login are built. The rest is design.

## Databases

| Database | Tables | Starts in |
|---|---|---|
| `vie_core` | 27 | M1 |
| `vie_image` | 4 | M2 |
| `vie_ai` | 3 | M2 |

From M2, each database also has `outbox_messages` and `processed_messages`. M5 adds `idempotency_records` to Core. All three databases run on one PostgreSQL server.

## Core

### Recognition

```mermaid
erDiagram
  organizations ||--o{ recognition_profiles : owns
  recognition_profiles ||--|{ profile_versions : has
  profile_versions ||--o{ analyses : used_by
  analyses ||--|{ analysis_images : includes
  analyses ||--o{ analysis_steps : runs
  analyses ||--o| analysis_results : produces
  analyses ||--o{ detected_objects : finds
  analyses ||--o{ reviews : may_have
  reviews ||--o{ corrections : contains
```

### Quality

```mermaid
erDiagram
  datasets ||--|{ dataset_versions : has
  dataset_versions ||--o{ dataset_items : contains
  dataset_items ||--o{ annotations : has
  dataset_versions ||--o{ evaluation_runs : tested_in
  profile_versions ||--o{ evaluation_runs : tested_by
  evaluation_runs ||--o{ evaluation_metrics : produces
```

### Accounts and business

```mermaid
erDiagram
  plans ||--o{ organizations : limits
  organizations ||--o{ memberships : has
  users ||--o{ memberships : joins
  users ||--o{ sessions : opens
  users ||--o{ photo_owners : adds
  users ||--o{ analyses : starts
  organizations ||--o{ invitations : sends
  organizations ||--o{ api_keys : owns
  organizations ||--o{ audit_logs : records
  organizations ||--o{ usage_records : counts
  organizations ||--o{ webhooks : owns
  webhooks ||--o{ webhook_deliveries : sends
```

## Image and AI

```mermaid
erDiagram
  images ||--o{ image_derivatives : has
  models ||--|{ model_deployments : runs_as
  model_deployments ||--o{ model_executions : records
```

## Database users

| User | Used by | Can do |
|---|---|---|
| `vie_core_owner` | Core's migrations | Create and change tables |
| `vie_core_app` | Core | Read and write rows |

Image and AI have the same pair. Two users are needed because PostgreSQL does not normally apply Row-Level Security to the owner of a table. No user can connect to another service's database.

## Keeping companies apart

```sql
ALTER TABLE analyses ENABLE ROW LEVEL SECURITY;

CREATE POLICY organization_only ON analyses
  USING (organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid)
  WITH CHECK (organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid);
```

- The service sets `app.organization_id` inside each transaction, so the value cannot remain on a shared connection.
- If it is missing, no rows are returned.
- Child tables also have `organization_id`, and their foreign keys include it. A record cannot be attached to another company's parent.
- `users` and `sessions` have no such policy, because VIE looks there before it knows the organization.
- Work across all organizations, such as sending messages, uses a small set of separate, reviewed functions.

## Rules the database enforces

| Rule | How |
|---|---|
| A published profile version never changes | Trigger that blocks changes to its content |
| A locked dataset version gets no new or changed items | Trigger. Deleting a photo is allowed, and marks the version incomplete. |
| One open review per analysis | Partial unique index |
| Never two active AIs | Partial unique index on `model_deployments.is_active` |
| An analysis is counted once | Unique `analysis_id` in `usage_records` |
| Box values are from 0 to 1 | Check constraint |
| The app cannot edit the audit log | `vie_core_app` can only add and read rows |

## Records in another service

An ID from another service has no foreign key. The code must handle a record that has been deleted. To keep history readable, Core saves the name of the AI with the analysis, and the model name and revision with each step's result.

## Migrations

- Every change is a migration in git, tested on an empty database and on one with data.
- Migrations run before the new version of a service starts.
- To rename or remove a column, first release code that no longer uses it, then remove it in a later release.

## Connections

Each process opens at most its pool size, which is 10 unless a setting such as `CORE_DATABASE_POOL_SIZE` changes it. Copies, processes and pool size multiply: three services with two processes each, in two copies, can open 120 connections. PostgreSQL allows 100 by default. Lower the pool size or add a connection pooler before adding many copies. The design allows a pooler, because the organization is set inside each transaction and not on the connection. Test it before using it.

## Growth

Ten thousand photos a day, analyzed one at a time, is about 3.7 million analyses a year, which PostgreSQL handles well with the listed indexes.

| Table | Why it grows | When it becomes slow or costly |
|---|---|---|
| `model_executions` | Uses the most space, because of `raw_output` | Move old raw answers to file storage |
| `detected_objects` | Has the most rows. At 10 objects a photo, that is about 37 million a year. | Split it by time. UUIDv7 IDs are in time order, so the IDs do not change. |
| Message tables | Every message adds rows | An [hourly job](../architecture/SERVICE-BOUNDARIES.md#cleaning-up) deletes old ones |
