# Decision Log

- **Purpose:** Index the decisions that shape the platform program, with their status and evidence.
- **Source baseline:** Verified 2026-12-20. Decisions taken earlier in the program are recorded in [Universal Platform Evolution Plan §2](../roadmap/universal-platform-evolution-plan.md); this log records new decisions and links to the canonical detail instead of restating it.
- **Status convention:** *Approved* = the owner explicitly decided. *Proposed* = a recommendation awaiting a decision. *Superseded* = replaced by a later entry.

## Decisions

| ID | Date | Decision | Status | Evidence / consequence |
|---|---|---|---|---|
| D-001 | 2026-12-20 | Phase 0 continues with static repository evidence only while PostgreSQL-dependent gates stay explicitly blocked rather than being inferred. | Approved (owner) | [Phase 0 Acceptance Report](../reports/phase-0-acceptance-report.md). Migration replay, DB integration suites and the tenant-integrity audit remain unverified. |
| D-002 | 2026-12-20 | The workspace stays single-owner (one Firebase UID) for now; multi-user organizations, teams and roles are deferred. | Approved (owner) | Enterprise tenancy remains a known gap (P0-F-11). No membership/role tables are added. |
| D-003 | 2026-12-20 | API-token management is consolidated on the server-owned actions with the fine-grained scope list; the legacy client-side `read/write/admin` path is removed. | Approved (owner) and implemented | Settings and Assistant now share `src/lib/apiTokenScopes.ts`, mirroring `api/_lib/tokenAuth.ts`. `typecheck`, 765 tests and the production build pass. |
| D-004 | 2026-12-20 | `db:migrate` is the canonical migration path; `db:apply` (the 34-table snapshot) is legacy/bootstrap-only. | Proposed | Recommendation from the [Relational Ownership Map](../database/relational-ownership-and-integrity-map.md) §6. Not yet approved; no script or deployment behavior was changed. |

| D-006 | 2026-12-20 | `/api/db/*` is rate-limited only for expensive or side-effecting actions (assistant chat/eval/propose, comms queue, social publish/tick, job step, provider syncs), per workspace in ten-minute windows; generic reads stay unlimited. | Approved (owner) and implemented | Limits live in `api/_lib/db.ts`; migration 0032 extends the limiter's action vocabulary. A limiter-store failure fails closed (503). |
| D-008 | 2026-12-20 | The owner authorized implementing the Idea domain (migration, API, UI) before the remaining Gate 0 verification items were closed. | Approved (owner) and implemented | The design review required by `AGENTS.md` is recorded in [Idea Aggregate Design](../domain/idea-aggregate.md); the migration is verified by the branch CI replay. Gate 0's catalog/production-snapshot comparison is still open. |

| D-009 | 2026-12-20 | The workflow definition tables carry the chain's only triggers: three of them, backed by two `crm` functions, so a published template version and its stage and transition rows cannot be edited or deleted while instances run on that version. | Proposed in the workflow foundation PR (0036); awaiting the owner's decision | Breaks the zero-trigger rule on purpose and in one place. `docs/database/schema-inventory.md`, `discovery.md`, `architecture-map.md`, `database-schema-design` and `database-performance` are updated in the same commit, which is the rule those files state. The alternative, enforcing it only in TypeScript, was rejected because every write path shares one pool with full rights and the integration test asserts the database refuses the update. |
| D-007 | 2026-12-20 | The assistant context includes contact names only - no email, phone or job title. | Approved (owner) and implemented | `assistant.ts` `jobContext`. A token holding only `assistant:chat` can no longer read contact details. |
| D-005 | 2026-12-20 | `sendReply` uses the existing `approved` status as the persisted send claim: atomic claim before provider I/O, 10-minute lease, provider call bounded at 15 s, guarded write-back. An unconfirmed provider outcome is recorded as `failed` with an explicit warning instead of being retried automatically. | Approved by delegation (owner asked for the fix); no schema change | Removes concurrent double-sends and blind retries without a migration. Residual risk: after an unconfirmed outcome the owner may resend after checking the platform. PostgreSQL regressions were added but not executed in this environment (no database). |

## How to use this log

1. Search for an existing decision before proposing a new one.
2. Record only decisions that are resolved or explicitly proposed; keep open questions in the [Architecture Gap Analysis](../architecture/architecture-gap-analysis.md).
3. Link to the document that owns the detail; do not copy specifications into the log.
