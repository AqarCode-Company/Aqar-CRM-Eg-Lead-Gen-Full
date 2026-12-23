# Current-State Architecture Assessment

- **Inspected ref:** `main`
- **Commit:** `0a119a513f652ecd46b640f83cf216ffa1f3b042`
- **Assessment date:** 2026-12-19
- **Status:** Phase 0 baseline; partial where runtime or full call-graph verification is unavailable.

## Executive summary

The repository is a React 19 + TypeScript SPA with a server-side Express/Vercel API layer and PostgreSQL accessed through `pg`. Firebase is used for authentication. The codebase is a modular monolith, not a set of independently deployed services. Frontend features call service modules; server handlers share logic under `api/_lib/`.

At the inspected commit the checked-in migration chain ran `0000` through `0024`, each with a
corresponding down migration. It now runs `0000` to `0042`, with `0041` held by an unmerged branch (verified 2026-12-22 against
`db/migrations/`); the replay-verified inventory covers `0000` to `0030` in
[docs/database/schema-inventory.md](../database/schema-inventory.md). Migration `0000` establishes the
core CRM schema; `0001` adds competitor intelligence, evidence, market needs/pains, and findings. Later
migrations add assistant, campaigns, communications, jobs, social, channels, website add-ons/pricing,
matching, rate limits, retry support, workspace-qualified foreign keys, API-token integrity and the
social publishing status.

No product schema or runtime code was changed as part of this assessment.

## Verified architecture

| Area | Verified implementation | Evidence |
|---|---|---|
| Frontend | React 19, TypeScript, Vite, lazy-loaded feature screens | `package.json`, `src/App.tsx` |
| API/runtime | Express server plus Vercel function adapters | `server.ts`, `api/`, architecture overview |
| Persistence | PostgreSQL/Neon via `pg`, server-side only | `api/_lib/db.ts`, database overview |
| Auth | Firebase client authentication; server-side token verification paths exist | `src/firebase/`, `api/_lib/tokenAuth.ts` |
| Data access | Central DB action handling plus feature services | `api/_lib/dbActions.ts`, `api/_lib/db.ts`, `src/services/crmService.ts` |
| Tests | Vitest unit and integration suites; E2E journey script | `package.json`, `api/_lib/*.test.ts`, `e2e/` |
| CI | `pnpm install --frozen-lockfile` on Node 26, client/server typecheck, Firebase rules lint, PostgreSQL migrations, tests, style check, production build | `.github/workflows/ci.yml` |

## Core schema inventory

### Migration 0000 — base CRM

Verified tables:
`activities`, `api_tokens`, `attachments`, `audit_logs`, `companies`, `contacts`, `countries`, `import_batches`, `import_rows`, `mapping_templates`, `opportunities`, `pipeline_stages`, `regions`, `saved_views`, `sectors`, `sources`, `tags`, `users`, `workspaces`.

### Migration 0001 — competitor intelligence

Verified tables:
`competitors`, `competitor_services`, `competitor_market_presence`, `competitor_digital_presence`, `competitor_tech_claims`, `competitor_pricing_observations`, `competitor_reviews`, `evidence_sources`, `competitor_evidence_links`, `competitor_company_links`, `market_needs`, `market_pains`, `competitor_findings`, plus `schema_migrations`.

### Later migrations

The database overview documents the feature progression through migration `0024` as it stood at this
commit. The entity-by-entity inventory this section asked for now exists:
[docs/database/schema-inventory.md](../database/schema-inventory.md) is generated from a replay of the
full chain and records 79 tables, 950 columns, 138 foreign keys (21 of them composite) and 213 indexes,
and [docs/database/relational-ownership-and-integrity-map.md](../database/relational-ownership-and-integrity-map.md)
records the ownership and integrity rules behind them.

## Existing application feature surface

The route map in `src/App.tsx` includes dashboard, prospects, companies, contacts, opportunities, activities/follow-ups, imports, competitors/market intelligence, assistant, campaigns, jobs, social, websites, channels, matching, reports, settings, and style.

The service module `src/services/crmService.ts` exposes operations for companies, contacts, opportunities, activities, attachments, saved views, workspace preferences, reference data, API tokens, audit logs, global search, and notifications. This module is large and should be treated as an existing API consumer boundary, not split or replaced without call-graph evidence.

## Security and tenancy observations

- The base schema uses `workspace_id` on core business records and foreign keys to `crm.workspaces` for many tables.
- Verified Firebase identity is the source for server-side workspace scope on the audited generic-write and campaign paths.
- BE-01/02 generic ownership boundaries, BE-03/04 campaign target integrity, BE-05 generic relationship validation, and BE-06 read-only historical audit are merged on main (PRs #115–#118); ID-scoped generic deletion is separately guarded (PR #119).
- `api_tokens` stores token hashes and scopes; a newly minted raw token is returned once to the caller and must not be persisted or logged.
- The exact authorization matrix, per-record access rules, and coverage of every specialized API action have not yet been fully traced. Do not infer that workspace scoping alone satisfies client-research confidentiality.
- Do not publish production data, tokens, customer PII, or private research in audit artifacts.

## Build/test baseline

Commands declared in `package.json`:
- `pnpm run typecheck`
- `pnpm run typecheck:server`
- `pnpm run lint`
- `pnpm run test`
- `pnpm run build`
- `pnpm run test:e2e`
- `pnpm run db:migrate:dry`

CI also applies migrations to a disposable PostgreSQL 16 service and runs the test suites. CI evidence: GitHub Actions run #590 passed on code baseline `9f665338c21980c73b6b1e308b6182aa63a36d06` (typechecks, Firebase rules lint, PostgreSQL migration/audit/security suites, unit/contract/integration tests, style validation, and production build). The subsequent main change through `0a119a5` was documentation-only.

## Known gaps / confidence

| Finding | Confidence | Follow-up |
|---|---|---|
| Current stack and runtime adapters | High | Confirm deployment settings and production environment separately |
| Migration filenames and high-level purpose | High | Parse all migration DDL and verify clean replay |
| Core CRM and competitor entities | High | Extract all columns, keys, and relationship constraints |
| Canonical ownership across all features | Medium | Trace every DB action to service and route callers |
| Authorization completeness | Low | Build action-by-action auth/workspace matrix and negative tests |
| Runtime schema parity with migrations | Low | Compare migration-built schema with a sanitized production schema snapshot |
| Duplicate or dead implementations | Low | Static and dynamic reference audit required |

## Phase 0 conclusion

The existing platform already has meaningful CRM, competitor intelligence, market needs/pains, evidence, opportunities, activity, communication, campaign, assistant, and automation capabilities. The next design should extend these bounded contexts and avoid parallel versions of existing concepts. Phase 0 remains incomplete until the ownership matrix, conflict register, full ERD, API boundary map, and migration compatibility plan are validated against all code and schema references.

## Workflow coverage

The detailed workflow maps and explanations are maintained in [Workflow Catalogue & Diagrams](workflows-catalog-and-diagrams.md). They cover existing application modules and separately label the proposed Universal Business Lifecycle and Workflow Engine. The diagrams are architecture-level maps; exact route-to-action and per-action authorization tracing remains an open Phase 0 requirement.

## Migration object inventory

An object-level inventory of migration-created tables, altered tables, and index names is available in [Database Migration Object Inventory](../database/migration-object-inventory.md). It is intentionally not represented as a complete column/constraint inventory; that extraction and disposable PostgreSQL replay remain Phase 0 gates.
