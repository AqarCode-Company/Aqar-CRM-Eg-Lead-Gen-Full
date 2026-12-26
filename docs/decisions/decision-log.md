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

| D-007 | 2026-12-20 | The assistant context includes contact names only - no email, phone or job title. | Approved (owner) and implemented | `assistant.ts` `jobContext`. A token holding only `assistant:chat` can no longer read contact details. |
| D-005 | 2026-12-20 | `sendReply` uses the existing `approved` status as the persisted send claim: atomic claim before provider I/O, 10-minute lease, provider call bounded at 15 s, guarded write-back. An unconfirmed provider outcome is recorded as `failed` with an explicit warning instead of being retried automatically. | Approved by delegation (owner asked for the fix); no schema change | Removes concurrent double-sends and blind retries without a migration. Residual risk: after an unconfirmed outcome the owner may resend after checking the platform. PostgreSQL regressions were added but not executed in this environment (no database). |
| D-009 | 2026-12-22 | The workspace deploys as one app in one Vercel project, not seven separate projects. | Approved (owner) | The owner took this decision directly on 2026-12-22; this log and the epic target in [#200](https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/issues/200) are its repository record. [Deployment Overview](../deployment/overview.md) owns the decision and its reasons; the `devops-vercel` skill carries the rule. Seven separate deploys were rejected on cross-origin sessions, seven copies of the shell and style layer, seven environment and accessibility targets, and the Hobby deployment quota. The switchover has not happened: `vercel.json` still builds `src/` with `dist` output, and moving its `crons` and `rewrites` into the app directory is part of the switchover commit. The epic target in #200 was reconciled to this decision on 2026-12-22 so the tracker and this entry state the same target. |
| D-010 | 2026-12-22 | Adopt the data lifecycle register as the one place a retention period is recorded, with the audit table's retention set to 24 months. | Proposed | [Data lifecycle register](../security/data-lifecycle-register.md) holds the column-level personal-data inventory, a proposed period per table with its reason, the ordered deletion procedure and the backup-reconciliation procedure; `data-lifecycle-and-privacy` states the rule that no purge runs before this row is approved. The 24 months is a recommendation, not an approved policy, and the register's other periods are proposed in the same document. |
| D-011 | 2026-12-22 | The gateway set is Paymob, Kashier and Fawry; Fawry is sold but not integrated until its callback documentation is opened and the six questions recorded in the skill are answered. | Approved (owner), relayed | The owner's decision, relayed by the main agent on 2026-12-22; this agent did not read the owner's message directly. [payments-and-billing](../../.agents/skills/payments-and-billing/SKILL.md) owns the six questions, the card-data boundary for all three gateways and the rule that a Fawry checkout is refused rather than served by another gateway. The catalogue seed (`0017_website_pricing.sql`) still says "Paymob or Fawry" and one sales answer said "Paymob or Kashier"; the code copy now names all three and the live catalogue row is an edit through the pricing editor. |
| D-013 | 2026-12-24 | The delivery & client-success domain is approved in the scope of 0041: delivery projects, milestones, deliverables, client documents and project-level handover notes, health and SLA targets; support cases, account-level health, escalation, renewal and expansion are deferred as separate features. | Approved (owner) | [General plan — Phase 6 current state, owner decisions 1 and 10](../architecture/general-plan.md). 0041 and `api/_lib/delivery.ts` are already on `main` through #371, and the scope is complete in the tree (`apps/delivery-success`). No owning domain document yet; B-45, B-46 and B-50 proceed on this approval. |
| D-014 | 2026-12-27 | TypeScript in `apps/` and `packages/` is linted with Oxlint and its type-aware engine. ESLint stays for `firestore.rules` only, and TypeScript is not downgraded. | Approved by delegation (owner asked for the best option on [#382](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/issues/382)) | `typescript-eslint` fails while loading against TypeScript 7, before any rule runs, so no rule selection repairs it. This replaces owner decision 3 of 2026-12-24 in the [general plan](../architecture/general-plan.md), which pinned TypeScript to a version that parser supports. Upgrade rule: `oxlint-tsgolint` follows the compiler (`7.1.2000` is built on TypeScript 7.1.2), so it changes in the same pull request as `typescript`. `scripts/check-workspace-lint.node.mjs` fails when the type-aware rules stop reporting. |
| D-015 | 2026-12-27 | The v2 line starts with a final `v2.0.0`, not a pre-release, before the migration phases are accepted. | Approved (owner) | The owner chose this over `v2.0.0-beta.1`. It replaces the note in [#200](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/issues/200) that kept `v2.0.0` until acceptance; the acceptance work itself is unchanged, and the release notes list what is missing. The Git tag is the only version number: [versioning policy](../engineering/versioning.md). |

## How to use this log

1. Search for an existing decision before proposing a new one.
2. Record only decisions that are resolved or explicitly proposed; keep open questions in the [Architecture Gap Analysis](../architecture/architecture-gap-analysis.md).
3. Link to the document that owns the detail; do not copy specifications into the log.

## D-012 — Commercial Proposal is its own aggregate

**Date:** 2026-12-24. **Status:** accepted.

**Decision.** A client-facing commercial proposal is stored in `crm.commercial_proposals`
(migration `0042`) with its own lifecycle, revision chain and issued reference. It is priced from
`crm.website_pricing_plans` / `crm.website_pricing_addons` and is distinct from an assistant proposal.

**Why.** The quote builder priced a client offer and persisted nothing, so a sent proposal could not
be found again, and the plan's Phase 4 named proposal versions, acceptance and revision with no
entity behind them. Neither the price list nor the assistant proposal aggregate has the semantics:
one is the catalogue, the other is an internal AI change suggestion.

**Consequences.** A proposal is a snapshot: a price-list edit does not rewrite an issued proposal, it
starts a revision. The server refuses a quote priced from a list that has since changed. See
[Commercial Proposal](../domain/commercial-proposal.md).
