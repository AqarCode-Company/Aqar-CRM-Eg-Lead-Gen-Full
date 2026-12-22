# Architecture Overview

- **Status:** Implemented
- **Audience:** Engineers, Architects, Contributors

## High-Level Architecture

AqarCode CRM is a bilingual (Arabic RTL / English LTR) React 19 + TypeScript application backed by an authenticated server-side PostgreSQL API.

```mermaid
flowchart LR
  UI[React 19 + Vite] -->|Firebase ID Token| Adapter{Runtime Adapter}
  Adapter -->|Express| ExpressSrv[server.ts]
  Adapter -->|Vercel| VercelFn[api/*.ts]
  ExpressSrv --> Lib[api/_lib/*]
  VercelFn --> Lib
  Lib --> PG[(PostgreSQL / Neon)]
  Lib --> Ext[Gemini / Resend / Meta / Sheets]
```

## Key Architectural Boundaries

1. **Frontend (`src/`):**
   - React 19 SPA with lazy-loaded route screens, Arabic-aware search normalization, and shared UI primitives (`src/styles/tokens.css`, `src/styles/primitives.css`).
   - `src/services/pgClient.ts` provides a Firestore-compatible query adapter that translates reads and writes into authenticated HTTP calls to `/api/*`.
2. **Runtime Adapters (`server.ts` & `api/`):**
   - `server.ts` runs Express + Vite in development/production on port 3000.
   - `api/` exposes Vercel serverless functions (`channels`, `cron`, `db`, `email`, `sheets`, `social`, `v1`, `webhooks`, `health.ts`).
   - Both adapters delegate to shared handlers in `api/_lib/`.
3. **Persistence (`db/migrations/`):**
   - PostgreSQL (Neon) accessed exclusively server-side via `pg` with parameterized queries and server-side allow-lists for table/column names.
   - Workspace isolation is enforced on every query using the verified Firebase `uid`.

## Platform Evolution

- [Universal Platform Evolution Plan](../roadmap/universal-platform-evolution-plan.md)
- [AI Agent Audit & Foundation Prompt](../agent-prompts/universal-platform-audit-and-foundation.md)

The evolution plan is a proposed target-state roadmap. Existing architecture remains authoritative until each phase is audited, approved, implemented, and validated.

## Phase 0 Evidence and Engineering Workflow

- [Current-state assessment](./current-state-assessment.md)
- [Domain ownership matrix](./domain-ownership-matrix.md)
- [Frontend-to-backend dependency map](./frontend-to-backend-dependency-map.md)
- [Next.js and seven-app migration roadmap](./migration/migration-roadmap.md) — Issue #201 inventory and migration gates; current Vite behavior remains authoritative until approved route slices pass acceptance.
- [Feature-to-app ownership inventory](./migration/feature-inventory.md) — maps each current feature module and public surface to one business app or shared Platform capability.
- [Domain dependencies](./migration/domain-dependencies.md) — records domain ownership, integrations, shared contracts, and cross-app boundaries.
- [Route acceptance matrix](./migration/acceptance-matrix.md) — lists route-by-route parity evidence required before migration.
- [API boundaries](./api-boundaries.md)
- [API action catalogue and authorization](./api-action-catalogue-and-authorization.md)
- [Target-state logical ERD](./target-state-logical-erd.md)
- [Existing workflows and diagrams](./workflows-catalog-and-diagrams.md)
- [Relational ownership and integrity map](../database/relational-ownership-and-integrity-map.md)
- [Backend referential-integrity audit](../security/backend-referential-integrity-audit.md)
- [Action-level authorization matrix](../security/action-level-authorization-matrix.md)
- [Implementation backlog](../roadmap/implementation-backlog.md)
- [Matt Pocock skills setup](../agents/matt-pocock-skills-setup.md)

These documents are evidence and execution guidance, not permission to introduce new schema. The current database/API remains authoritative until the relevant domain decisions, security invariants, migration plan, and tests are approved.

## Related Documentation

- [API Contract](../architecture/api-contract.md) & [API Conventions](../architecture/api-contract-conventions.md)
- [Database Overview](../database/overview.md)
- [Security Overview](../security/overview.md)
