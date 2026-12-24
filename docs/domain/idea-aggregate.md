# Idea Aggregate Design

- **Purpose:** Define the Idea domain completely enough to review a migration: ownership, fields, lifecycle, invariants, relationships, API, authorization, migration plan, tests and acceptance criteria.
- **Source baseline:** Repository snapshot verified 2026-12-20 (no `.git`).
- **Status:** **Implemented** (backend, migration `0034`, screen) under the owner authorization recorded as D-008. The migration is verified by the branch CI replay; the remaining Gate 0 catalog comparison is still open. Names in this document are logical; the actual SQL is in `db/migrations/0033_ideas.sql`.
- **Related:** [Context Map](context-map.md) (C10), [Canonical Entity Registry](canonical-entity-registry.md), [Target-State Logical ERD](../architecture/target-state-logical-erd.md), [Implementation Backlog](../roadmap/implementation-backlog.md).

## 1. Why a new aggregate is justified

| Existing concept | Why it cannot own an Idea |
|---|---|
| `opportunities` | A commercial pursuit with value, stage and probability. An Idea precedes validation and may never become a sale. |
| `assistant_proposals` | Internal AI-generated change suggestions. Not a human hypothesis with an owner and lifecycle. |
| `market_needs` / `market_pains` | Problem intelligence captured from the market. An Idea is a proposed response or hypothesis, and may create or reference them. |
| `competitor_findings` | Interpreted competitor observations. They may be an Idea's origin, not the Idea. |
| `pipeline_stages` | Sales states. Reusing them would couple ideation to the sales pipeline. |

Evidence: the registry records no Idea storage, and the traceability matrix marks Idea Management **Missing**.

## 2. Ownership

- **Bounded context:** C10 Innovation & Discovery (proposed).
- **Tenant root:** `workspace_id` from verified server identity only.
- **Record owner:** a workspace member. Today that is the single workspace user; when membership exists (D-002), `owner_id` can point at a member.
- **No client-specific sharing at first.** Ideas are workspace-internal. Record-level access for client research is a separate decision.

## 3. Proposed fields

Logical names; SQL naming follows the repository convention (`snake_case`).

| Field | Type / rule | Required | Notes |
|---|---|---|---|
| `id` | text PK | yes | UUID. |
| `workspace_id` | text FK → `crm.workspaces(id)` on delete cascade | yes | Never caller-supplied. |
| `title` | text, 1–160 | yes | The only field needed to submit. |
| `summary` | text, ≤ 4000 | no | What the idea is. |
| `problem_statement` | text, ≤ 4000 | no | The problem it believes exists. |
| `hypothesis` | text, ≤ 4000 | no | What would have to be true. |
| `target_audience` | text, ≤ 500 | no | Who it serves. |
| `expected_value` | text, ≤ 2000 | no | Qualitative at first; no invented numeric score. |
| `origin` | enum: `user`, `customer_feedback`, `competitor_gap`, `research_finding`, `support_issue`, `other` | yes (default `user`) | Where it came from. |
| `origin_detail` | text, ≤ 1000 | no | Free note or external reference. |
| `sector_id` | text, optional, same workspace | no | Reuses the only industry taxonomy. |
| `company_id` | text, optional, same workspace | no | For customer-originated ideas. |
| `priority` | smallint 0–100, default 0 | no | Manual ordering; no formula until a method is approved. |
| `status` | enum (see §4) | yes | Default `draft`. |
| `decision_reason` | text, ≤ 2000 | on rejection | Required when `status = rejected`. |
| `validation_notes` | text, ≤ 4000 | no | Why it was validated or parked. |
| `converted_type` | enum `research_project` / `solution` / `opportunity` | no | Set only by the conversion command. |
| `converted_id` | text | no | Target id; unique with `converted_type` per idea. |
| `converted_at` | timestamptz | no | One conversion per idea. |
| `evaluation_impact` / `evaluation_confidence` / `evaluation_effort` | smallint 1–5 | no | The evaluation, added in `0044`. All three or none: a score from two of three cannot be reproduced. |
| `evaluation_sector_id` | text, optional, same workspace | no | The sector the score was given against, from `crm.sectors`. A snapshot, not a join to `sector_id`: a score given against hotels must not read as a score against travel after the idea moves. |
| `evaluation_notes` | text, ≤ 2000 | no | Why the criteria were scored that way. |
| `evaluated_at` / `evaluated_by` | timestamptz / text | no | When, and who. Present exactly when the criteria are. |
| `created_at` / `updated_at` | timestamptz | yes | Server clock. |

Deliberately excluded: client PII, free-form JSON payloads, workflow status and monetary value. Attachments are rows in `crm.attachments` keyed by `idea_id` (`0044`), not a field on the idea: the file lives in the repository's S3-compatible bucket and the row holds its key, its size and who uploaded it.

## 4. Lifecycle

```
draft ──submit──► submitted ──review──► under_review
                                          ├─validate──► validated ──convert──► converted
                                          ├─reject────► rejected
                                          └─park──────► parked ──reopen──► under_review
any non-converted state ──archive──► archived
```

| Transition | From | To | Required data | Actor |
|---|---|---|---|---|
| submit | `draft` | `submitted` | title | owner |
| start review | `submitted` | `under_review` | — | owner |
| validate | `under_review` | `validated` | validation notes | owner |
| reject | `under_review` | `rejected` | decision reason | owner |
| park | `under_review` | `parked` | reason | owner |
| reopen | `parked` | `under_review` | — | owner |
| convert | `validated` | `converted` | target type + id | owner |
| archive | not `converted` | `archived` | — | owner |

Rules:

1. Every transition is a conditional update (`where id = $1 and workspace_id = $2 and status = $expected`). Two concurrent requests: one wins, the other gets 409.
2. `converted` is terminal; the idea keeps its history and points at the target.
3. Conversion is a separate command that creates or links the target in the same transaction where possible; it is idempotent (a retry returns the existing conversion).
4. Status is the Idea's own lifecycle, never workflow execution status.

## 5. Invariants

- Workspace comes from the authenticated identity; a client-supplied workspace/owner is refused (the existing generic-write rule already enforces this).
- `sector_id` and `company_id` must belong to the same workspace (server-side relationship validation, like the generic allow-list).
- A rejected idea has a reason; a converted idea has a target type and id.
- No client PII and no secrets in any field.
- Archival is a state, not a row deletion.
- Audit: each transition writes an `audit_logs` row with actor, previous/next status and reason.

## 6. API contract (proposed actions)

| Action | Purpose | Input | Auth |
|---|---|---|---|
| `ideas-page` | Filtered, keyset-paginated list; a converted row carries `convertedTitle` next to `convertedId` | status, origin, sector, search, cursor | Firebase session |
| `idea-get` | One idea with its conversion target summary | id | session |
| `idea-save` | Create or update editable fields | id?, fields | session |
| `idea-transition` | One lifecycle transition | id, transition, reason? | session |
| `idea-convert` | Convert a validated idea | id, targetType, target fields | session |
| `idea-evaluate` | Score the idea on impact, confidence and effort against a sector; writes the evaluation and its audit row in one statement | id, impact, confidence, effort, notes?, sectorId? | session |
| `audit-history` | One record's audit rows, newest first, with actor and previous/new values | entity, entityId, limit?, cursor? | session |
| `attachments-page` | The attachments of one record, with a time-limited download link | entity, entityId, limit? | session |
| `attachment-upload` | Store a file (≤ 5 MiB) and write its row and audit entry in one statement | entity, entityId, fileName, mimeType?, contentBase64 | session |

API tokens get no Idea scope in the first version: no integration needs it, and a scope is a security contract that should be added only with a consumer.

## 7. Persistence and migration plan

- Additive migration `0034_ideas.sql` (implemented): `crm.ideas` with `workspace_id` FK, `unique (workspace_id, id)` for future composite references, CHECKs for status/origin/conversion, indexes `(workspace_id, status, updated_at desc)`, `(workspace_id, sector_id)`, `(workspace_id, company_id)` and a partial unique index on the conversion target.
- The first implementation enforces sector/company ownership in the save handler; composite FKs to `crm.sectors (workspace_id, id)` and `crm.companies (workspace_id, id)` are a follow-up (the 0025–0029 pattern).
- Conversion links an existing opportunity (it does not create one), so the CRM's own creation rules stay canonical.
- Down migration drops only the new table (it has no data before release).
- No backfill. No change to existing tables.
- The migration is reviewed against a clean PostgreSQL 16 replay and a representative snapshot before merge.

## 8. Authorization

- Workspace-scoped session; no role model exists (D-002).
- Record scope: the whole workspace. Client-specific sharing is out of scope until record-level access exists.
- The conversion command inherits the target's authorization (it cannot create an opportunity for a foreign company).

## 9. Tests

- **Unit:** state machine (every allowed/forbidden transition), field validation, conversion payload.
- **PostgreSQL:** cross-workspace sector/company refused; foreign idea is not returned or updated; concurrent transition yields one winner; conversion retry is idempotent.
- **Contract:** the five actions appear in `DB_ACTIONS` and the OpenAPI spec.
- **UI:** list/detail/create, Arabic RTL and English LTR, keyboard, empty/loading/error states.

## 10. Acceptance criteria

1. No Idea behavior is reachable through Opportunity, assistant proposal or pipeline tables.
2. Every transition is conditional, audited and tested at the database boundary.
3. A converted idea is traceable to exactly one target and cannot be converted twice.
4. Cross-workspace references are refused by tests.
5. The schema is additive, with a down migration and no backfill.

## 11. Open questions

1. ~~Scoring: manual priority only, or an approved impact/confidence/effort method?~~ Answered by `0044`: impact × confidence × ease (effort inverted), each 1–5, normalised to 100, recorded with the sector it was given against.
2. Which conversion targets are needed first: opportunity (exists), research project (proposed), solution (proposed)?
3. Should Ideas link to evidence sources directly, or only through a future ResearchProject?
4. Is the idea list a full screen or a section inside the dashboard?
