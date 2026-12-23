<div align="center">

# AqarCode CRM

**Bilingual B2B Real-Estate CRM & Multi-Channel Growth Platform**  
Arabic (**RTL** default) &bull; English (**LTR**) &bull; Workspace-Isolated PostgreSQL API

<p>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-7.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 7.0" /></a>
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19" /></a>
  <a href="https://vite.dev/"><img src="https://img.shields.io/badge/Vite-8.3-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 8.3" /></a>
  <a href="https://pnpm.io/"><img src="https://img.shields.io/badge/pnpm-12.23-F69220?style=for-the-badge&logo=pnpm&logoColor=white" alt="pnpm 12.23" /></a>
  <a href="https://neon.tech/"><img src="https://img.shields.io/badge/PostgreSQL-Neon-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL Neon" /></a>
  <a href="https://firebase.google.com/"><img src="https://img.shields.io/badge/Auth-Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=black" alt="Firebase Auth" /></a>
</p>

<p>
  <a href="#core-capabilities">Capabilities</a> &bull;
  <a href="#architecture--d-009-topology">Architecture</a> &bull;
  <a href="#workspace-layout">Structure</a> &bull;
  <a href="#quick-start">Quick Start</a> &bull;
  <a href="#commands">Commands</a> &bull;
  <a href="#quality-gates">Quality Gates</a> &bull;
  <a href="#documentation-hub">Docs</a>
</p>

</div>

---

> [!IMPORTANT]
> **Authentication & Data Boundary:** Firebase Authentication establishes user identity. Every CRM record is read and written exclusively through the authenticated server-side PostgreSQL API (`api/`). The browser **never** connects directly to PostgreSQL or supplies authoritative workspace/owner IDs.

> [!NOTE]
> **Migration Phase Gate ([D-009](docs/architecture/migration/migration-roadmap.md)):** Two states coexist during Epic [#200](https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/issues/200):
> - **Current (governs today):** React 19 + Vite SPA (`src/App.tsx`, `index.html`, `vite.config.ts`), `pnpm@12.23.0`, Express (`server.ts`) + Vercel Functions (`api/`) over shared `api/_lib` handlers.
> - **Target (governs after cutover):** One deployable **Next.js App Router** application on **one Vercel project**, with seven `apps/` directories as business/domain ownership boundaries, shared `packages/`, and the same central backend and PostgreSQL database.

---

## Core Capabilities

| Domain | Highlights |
|---|---|
| **Company & Pipeline Workspace** | Company profiles, contacts, opportunities, activities, attachments, audit trails, saved views, bulk actions, and table/Kanban pipelines |
| **Arabic-Aware Search** | Normalizes alef variants, taa marbuta, yaa, diacritics, tatweel, Arabic-Indic digits, and common definite-article variants |
| **Spreadsheet Imports** | CSV, multi-sheet XLSX workbooks, and public Google Sheets via authenticated server proxy with templates, duplicate resolution, error reports, and undo |
| **Competitor Intelligence** | Competitor directory, workbook import center, side-by-side comparison, market signals, and human-approved conversion into opportunities |
| **Social Media & Chatbot Ops** | Content calendar, approval queues, Meta publishing/DMs/comments, and multi-transport chatbot service |
| **AI Assistant** | Configurable provider/skill orchestration for CRM workflows with encrypted credentials |
| **Operational API** | Workspace-scoped PostgreSQL access, Firebase ID-token verification, rate limiting, Resend email/webhooks, and OpenAPI spec at `/api/v1/openapi.json` |

---

## Technology Stack

| Layer | Technology |
|---|---|
| **Frontend (Current)** | React 19, TypeScript 7, Vite 8.3, Tailwind CSS v4, Motion, Recharts, Lucide Icons |
| **Package Manager** | `pnpm@12.23.0` (`pnpm-workspace.yaml`, committed `pnpm-lock.yaml`) |
| **Runtime Adapters** | Express (`server.ts`), Vercel Serverless Functions (`api/`), `tsx` |
| **Database** | PostgreSQL (Neon) via `pg`, versioned SQL migrations (`db/migrations/0000`–`0039`) |
| **Identity & Security** | Firebase Auth (client) + server-side ID-token verification, composite tenant FKs, Semgrep tenant rules |
| **Integrations** | Google Gemini (`@google/genai`), Resend (email & webhooks), Meta (social), Google Sheets proxy |
| **Testing & Audits** | Vitest, Testing Library, Playwright, `axe-core` + Puppeteer, ESLint (`firestore.rules`), `tsc` |

---

## Architecture & D-009 Topology

```mermaid
flowchart TD
  Browser["React 19 + Vite SPA (src/) / Next.js App Router (target)"]
  Auth["Firebase Authentication"]
  Express["Express Adapter (server.ts)"]
  Vercel["Vercel Functions (api/*)"]
  Lib["Shared Server Handlers (api/_lib/*)"]
  PG[("PostgreSQL / Neon")]
  Ext["Gemini · Resend · Meta · Sheets"]

  Browser --> Auth
  Browser -->|"Bearer ID Token"| Express
  Browser -->|"Bearer ID Token"| Vercel
  Express --> Lib
  Vercel --> Lib
  Lib --> PG
  Lib --> Ext
```

- **Shared handlers (`api/_lib/`):** Both `server.ts` and `api/*.ts` delegate here so business rules, authorization, and SQL live in one place.
- **Query adapter (`src/services/pgClient.ts`):** Translates service-layer reads and writes into authenticated HTTP calls to `/api/*`.
- **SQL safety:** Every value is parameterized; table and column names resolve through server-side allow-lists; composite foreign keys enforce `(workspace_id, id)` tenant integrity.

### Business Domain Boundaries (`apps/`) & Shared Platform (`packages/`)

Under **D-009**, the seven `apps/` directories are domain ownership boundaries — **not** seven separate deployables or Vercel projects.

<details>
<summary><strong>View all 7 domain directories and 11 shared packages</strong></summary>

#### Domain Directories (`apps/`)
| Directory | Ownership |
|---|---|
| `apps/commercial-hub` | Websites, pricing, and commercial catalog journeys |
| `apps/crm-sales` | Companies, contacts, opportunities, deals, and pipeline journeys |
| `apps/delivery-success` | Delivery and customer success workflows |
| `apps/growth-operations` | Jobs, imports, campaigns, social, channels, matching, reports, settings, assistant |
| `apps/market-research` | Competitor directory, imports, comparisons, and market intelligence |
| `apps/solution-studio` | Solution design and packaging journeys |
| `apps/venture-studio` | Venture ideas and exploration journeys |

#### Shared Packages (`packages/`)
`api-client` · `auth` · `contracts` · `design-tokens` · `i18n` · `shared-utils` · `telemetry` · `tenant-context` · `testing` · `typescript-config` · `ui`

</details>

For full architectural context, see [docs/architecture/overview.md](docs/architecture/overview.md).

---

## Workspace Layout

```text
.
├── api/                 # Vercel serverless functions & shared handlers (api/_lib/)
├── apps/                # Seven D-009 domain ownership boundaries (one deployable app)
├── db/migrations/       # Versioned up/down SQL migrations (0000–0039)
├── docs/                # Architecture, database, security, migration & ops docs
├── e2e/                 # End-to-end journey tests (legacy Vite & Next.js runtime)
├── ops/                 # Operational configs, alert rules & runbooks
├── packages/            # Shared workspace packages (@aqar/*)
├── public/              # Static & PWA assets
├── scripts/             # Build, style-layer, migration, a11y, and contract scripts
├── src/                 # Current React 19 + Vite SPA (authoritative until cutover)
├── tests/               # Vitest unit, guard & contract suites
├── .github/workflows/   # CI, CodeQL, Semgrep, dependency audit, a11y & E2E workflows
├── server.ts            # Express + Vite dev/prod server adapter
├── vercel.json          # Single-project Vercel build, routing & cron configuration
└── pnpm-workspace.yaml  # pnpm workspace definition
```

---

## Quick Start

### Prerequisites

- **Node.js** `24.15.x` or `26.x` and **pnpm** `12.23.0`
- **PostgreSQL 16+** database (Neon in production; local PostgreSQL for dev)
- **Firebase** project with Authentication enabled

### Standard Setup

```bash
# 1. Clean reproducible install
pnpm install --frozen-lockfile

# 2. Copy and configure environment variables
cp .env.example .env

# 3. Apply versioned database migrations
pnpm run db:migrate

# 4. Start Express + Vite dev server on http://127.0.0.1:3000
pnpm run dev
```

<details>
<summary><strong>Alternative: Disposable Local Dev Rig (no hosted DB required)</strong></summary>

`scripts/rig-up.sh` spins up a disposable PostgreSQL instance on port `55432`, applies the full migration chain, starts the Firebase auth emulator, seeds a verified user and workspace, and serves the app on port `3000`.

```bash
bash scripts/rig-up.sh          # Start or resume the disposable rig
bash scripts/rig-up.sh --reset  # Wipe DB and re-seed from scratch
```

See [docs/development/dev-rig.md](docs/development/dev-rig.md) for details.

</details>

---

## Environment Configuration

| Variable | Scope | Purpose |
|---|---|---|
| `VITE_FIREBASE_*` | Client | Firebase web SDK config (public browser values only) |
| `DATABASE_URL` | Server | PostgreSQL connection string (**never** prefix with `VITE_`) |
| `FIREBASE_API_KEY` | Server | Server-side Firebase Identity Toolkit verification |
| `APP_URL` | Server | Public origin URL for callbacks and email links |
| `GEMINI_API_KEY` | Server | Optional AI assistant provider key |
| `RESEND_API_KEY`, `EMAIL_FROM`, `RESEND_WEBHOOK_SECRET` | Server | Optional outbound email & webhook signature verification |
| `ASSISTANT_ENCRYPTION_KEY`, `CRON_SECRET` | Server | Encryption key for stored provider secrets & cron auth |

See `.env.example` for the complete documented variable list.

---

## Commands

Run with `pnpm run <script>`. Full script reference lives in [CONTRIBUTING.md](CONTRIBUTING.md#commands).

| Command | Purpose |
|---|---|
| `dev` | Start Express + Vite dev server on port `3000` |
| `build` | Run style-layer check, Vite build, SEO generation, and asset verification |
| `start` | Start Express server in production mode |
| `typecheck` | Client TypeScript check (`tsc --noEmit`) |
| `typecheck:server` | Server & `api/` TypeScript check (`tsconfig.server.json`) |
| `lint` | ESLint over `firestore.rules` (`--max-warnings=0`) |
| `check:style` | Enforce token/primitive layer (no raw design literals) |
| `check:docs` | Validate relative Markdown links and non-empty docs |
| `check:boundaries` | Enforce package/app import boundaries |
| `db:migrate` / `db:migrate:dry` | Apply pending migrations or preview read-only |
| `db:drill` | Dump/restore verification drill (`--source` / `--target`) |

---

## Quality Gates

| Command | Scope |
|---|---|
| `pnpm run test` | Vitest unit, guard, and contract suites |
| `pnpm run test:postgres` | Tenant-boundary suite against `TENANT_BOUNDARY_TEST_DATABASE_URL` |
| `pnpm run test:e2e` | Full UI journey asserted against PostgreSQL (`e2e/journey.mjs`) |
| `pnpm run audit:a11y` | Route-by-route `axe-core`, keyboard & responsive audit (RTL/LTR) |
| `pnpm run audit:tenant-integrity` | Read-only audit of composite FKs and workspace boundaries |
| `pnpm run contract:verify` | Assert running server matches generated OpenAPI contract |
| `pnpm run alerts:check` | Evaluate `ops/alerts.json` against app metrics |
| `pnpm run audit:deps` | `pnpm audit --audit-level=high` + tarball regression probe |

> [!TIP]
> CI runs `scripts/assert-db-suites.mjs` after `vitest` so skipped database suites are **never** silently reported as passing.

---

## Deployment & Rollback

1. **Vercel (Primary, Single Project):** Builds the static client and routes `/api/*` to serverless functions, plus two scheduled jobs (`/api/cron/social` daily and `/api/channels/feed` daily + 15-min retry schedule in [vercel.json](vercel.json)).
2. **Express (`server.ts`):** Self-hosted Node runtime serving the client bundle and shared API handlers.
3. **Health & Readiness:** `/api/health` exposes service status. See [docs/deployment/overview.md](docs/deployment/overview.md) and [docs/deployment/observability.md](docs/deployment/observability.md).

---

## Documentation Hub

Browse the complete index at **[docs/README.md](docs/README.md)**.

| Area | Key Documents |
|---|---|
| **Architecture & Migration** | [overview.md](docs/architecture/overview.md) · [migration-roadmap.md](docs/architecture/migration/migration-roadmap.md) · [acceptance-matrix.md](docs/architecture/migration/acceptance-matrix.md) |
| **API & Contracts** | [api-contract.md](docs/architecture/api-contract.md) · [api-contract-conventions.md](docs/architecture/api-contract-conventions.md) |
| **Database & Recovery** | [database/overview.md](docs/database/overview.md) · [backup-restore.md](docs/database/backup-restore.md) |
| **Security & Isolation** | [security/overview.md](docs/security/overview.md) · [action-level-authorization-matrix.md](docs/security/action-level-authorization-matrix.md) · [backend-referential-integrity-audit.md](docs/security/backend-referential-integrity-audit.md) |
| **Testing & Accessibility** | [e2e.md](docs/development/e2e.md) · [a11y-audit.md](docs/a11y/a11y-audit.md) · [ACCESSIBILITY.md](ACCESSIBILITY.md) |
| **Governance & Policies** | [CONTRIBUTING.md](CONTRIBUTING.md) · [AGENTS.md](AGENTS.md) · [SECURITY.md](SECURITY.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) |

---

## Security & Governance

- Never commit `.env` files, service-account JSON, tokens, or production customer data.
- Report vulnerabilities privately following [SECURITY.md](SECURITY.md).
- Read [AGENTS.md](AGENTS.md) for non-negotiable architectural and tenant-isolation invariants before contributing.
