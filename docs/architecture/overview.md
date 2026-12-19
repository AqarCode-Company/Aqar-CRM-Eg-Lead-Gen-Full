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
   - Server handlers derive workspace scope from the verified Firebase `uid` on audited paths. The generic-write and campaign/relationship paths have dedicated tenant-boundary tests; specialized actions, webhooks, cron jobs, and provider callbacks still require action-by-action verification. Workspace scoping alone does not prove record-level client confidentiality.

## Universal Platform Evolution

- [Universal Platform Evolution Plan](../roadmap/universal-platform-evolution-plan.md)
- [AI Agent Audit & Foundation Prompt](../agent-prompts/universal-platform-audit-and-foundation.md)

The evolution plan is a proposed target-state roadmap. Existing architecture remains authoritative until each phase is audited, approved, implemented, and validated.

The Phase 0 repository assessment and proposed implementation sequence are tracked in:
- [Current-State Assessment](current-state-assessment.md)
- [Architecture Gap Analysis](architecture-gap-analysis.md)
- [Domain Ownership Matrix](domain-ownership-matrix.md)
- [Conflict & Duplication Register](conflict-duplication-register.md)
- [Target-State Logical ERD](target-state-logical-erd.md)
- [API Boundaries](api-boundaries.md)
- [Migration Compatibility Strategy](migration-compatibility-strategy.md)
- [Implementation Backlog](../roadmap/implementation-backlog.md)

Phase 0 documents are an initial evidence-backed baseline and must be reviewed/completed before product schema or behavior changes.

## Repository Workflow Catalogue

See [Repository Workflow Catalogue & End-to-End Diagrams](workflows-catalog-and-diagrams.md) for source-backed flow maps covering authentication and tenant isolation, core CRM, prospect qualification, imports, competitor intelligence, assistant proposals, extraction jobs, campaigns and communications, social publishing, channel calendar feeds, chatbot conversations, website pricing, work matching, webhooks, CI/release, and the proposed universal business lifecycle and workflow engine.

- [API Action Catalogue and Authorization Boundaries](api-action-catalogue-and-authorization.md)
- [Database Migration Object Inventory](../database/migration-object-inventory.md)
- [Action-Level Authentication and Workspace Authorization Matrix](../security/action-level-authorization-matrix.md)
- [Non-DB API Endpoint Inventory and Trust Boundaries](../security/non-db-api-endpoints-and-trust-boundaries.md)
- [Social OAuth and Publishing Reliability Review](../security/social-oauth-and-publishing-reliability-review.md)
- [Frontend-to-Backend Dependency Map](frontend-to-backend-dependency-map.md)
- [Relational Ownership and Integrity Map](../database/relational-ownership-and-integrity-map.md)
- [Backend Referential Integrity and Authorization Audit](../security/backend-referential-integrity-audit.md)

## Related Documentation

- [API Contract](../api-contract.md) & [API Conventions](../api-contract-conventions.md)
- [Database Overview](../database/overview.md)
- [Security Overview](../security/overview.md)
