# AqarCode CRM

[![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8.3-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-4169E1?logo=postgresql&logoColor=white)](https://neon.tech/)
[![Firebase Auth](https://img.shields.io/badge/Auth-Firebase-FFCA28?logo=firebase&logoColor=black)](https://firebase.google.com/)

A bilingual (**Arabic RTL** default / **English LTR**) multi-sector B2B CRM for managing companies, contacts, opportunities, activities, follow-ups, spreadsheet imports, competitor intelligence, AI assistant workflows, and social media operations.

> [!IMPORTANT]
> **Authentication & Data Boundary:** Firebase Authentication establishes the signed-in user identity. All CRM records are read and written through the authenticated server-side PostgreSQL API (`api/`). The browser never connects directly to PostgreSQL.

---

## Table of Contents

- [Core Capabilities](#core-capabilities)
- [Technology Stack](#technology-stack)
- [Architecture Overview](#architecture-overview)
- [Repository Structure](#repository-structure)
- [Prerequisites](#prerequisites)
- [Quick Start](#quick-start)
- [Environment Configuration](#environment-configuration)
- [Available Commands](#available-commands)
- [Testing & Quality Gates](#testing--quality-gates)
- [Documentation Navigation](#documentation-navigation)
- [Deployment Overview](#deployment-overview)
- [Security](#security)

---

## Core Capabilities

- **Company & Pipeline Workspace:** Company profiles, contacts, opportunities, activities, attachments, audit history, saved views, bulk actions, and table/Kanban workflows.
- **Arabic-Aware Search:** Normalizes Arabic alef variants, taa marbuta, yaa, diacritics, tatweel, and Arabic-Indic digits; supports common definite-article variants.
- **Spreadsheet Imports:** CSV, multi-sheet XLSX workbooks, and public Google Sheets via an authenticated server-side proxy with mapping templates, duplicate resolution, error reports, and undo.
- **Competitor Intelligence:** Dedicated competitor directory, workbook import centre, side-by-side comparison, market intelligence, and human-approved findings conversion into opportunities.
- **Social Media & Chatbot Services:** Content planning, approval queues, Meta publishing/DMs/comments integration, and multi-transport chatbot service.
- **AI Assistant:** Configurable provider/skill system for CRM workflows.
- **Operational API:** Workspace-scoped PostgreSQL access, Firebase ID-token verification, rate limiting, audit records, Resend email integration, and OpenAPI spec at `/api/v1/openapi.json`.

---

## Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Motion, Recharts, Lucide Icons |
| **Backend / Adapters** | Express (`server.ts`), Vercel Serverless Functions (`api/`), `tsx` |
| **Database** | PostgreSQL (Neon) via `pg`, versioned SQL migrations (`db/migrations/0000`–`0053`) |
| **Authentication** | Firebase Authentication (client) + Firebase Identity Toolkit / ID-token verification (server) |
| **Integrations** | Google Gemini (`@google/genai`), Resend (email & webhooks), Meta (social), Google Sheets proxy |
| **Testing & Quality** | Vitest, Testing Library, `axe-core` + Puppeteer (a11y & E2E), ESLint (Firestore rules), `tsc` |

---

## Architecture Overview

```mermaid
flowchart TD
  Browser[React 19 + Vite Client] --> Auth[Firebase Authentication]
  Browser -->|Bearer ID Token| API[Authenticated CRM API]
  API --> Verify[Firebase ID Token Verification]
  Verify --> PG[(PostgreSQL / Neon)]
  API --> Mail[Resend Email & Webhooks]
  API --> AI[Gemini / AI Providers]
  Express[Express Adapter: server.ts] --> API
  Vercel[Vercel Adapter: api/*] --> API
```

- `api/_lib` contains shared server-side handlers used by both the Express adapter (`server.ts`) and Vercel API functions (`api/`).
- `src/services/pgClient.ts` translates service-layer queries into authenticated PostgreSQL API calls.
- All SQL values are parameterized; table and column names are resolved through server-side allow-lists.

For deeper details, see [docs/architecture/overview.md](docs/architecture/overview.md).

---

## Repository Structure

```text
.
├── api/                 # Vercel serverless functions & shared handlers (api/_lib)
├── db/migrations/       # Versioned up/down SQL migrations (0000–0053)
├── docs/                # Project documentation (see docs/README.md)
├── e2e/                 # End-to-end journey tests
├── ops/                 # Operational configs & runbooks
├── public/              # Static & PWA assets
├── scripts/             # Build, style-layer, migration, a11y, and contract scripts
├── src/                 # React 19 frontend application
├── tests/               # Vitest unit & contract tests
├── .github/workflows/   # GitHub Actions CI and E2E workflows
├── server.ts            # Express + Vite dev/prod server adapter
├── vercel.json          # Vercel build & routing configuration
└── firestore.rules      # Firebase rules source, linted by CI
```

---

## Prerequisites

- **Node.js** 24.15.x or 26.x and **pnpm** (`pnpm-lock.yaml` is committed for reproducible CI installs)
- **PostgreSQL** database (e.g., Neon)
- **Firebase** project with Authentication enabled

---

## Quick Start

1. **Clone and install dependencies:**

   ```bash
   pnpm install --frozen-lockfile
   ```

2. **Configure environment variables:**

   ```bash
   cp .env.example .env
   ```

   Fill in your Firebase web config, `DATABASE_URL`, and `FIREBASE_API_KEY`. See [docs/development/setup.md](docs/development/setup.md) for details.

3. **Apply database migrations:**

   ```bash
   pnpm run db:migrate
   ```

4. **Start the development server (port 3000):**

   ```bash
   pnpm run dev
   ```

---

## Environment Configuration

| Variable | Scope | Purpose |
|---|---|---|
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID` | Client | Firebase web SDK configuration |
| `DATABASE_URL` | Server | PostgreSQL connection string (never expose to client) |
| `FIREBASE_API_KEY` | Server | Server-side Firebase Identity Toolkit verification |
| `APP_URL` | Server | Public application URL for callbacks and links |
| `GEMINI_API_KEY` | Server | Optional AI assistant features |
| `RESEND_API_KEY`, `EMAIL_FROM`, `RESEND_WEBHOOK_SECRET` | Server | Optional outbound email & webhook verification |

See `.env.example` for the complete list and inline notes.

---

## Available Commands

| Command | Description |
|---|---|
| `pnpm run dev` | Start Express + Vite development server on port 3000 |
| `pnpm run build` | Check style layer, build Vite production bundle, and verify assets |
| `pnpm run start` | Start Express server in production mode |
| `pnpm run typecheck` | Run TypeScript type-check (`tsc --noEmit`) |
| `pnpm run typecheck:server` | Run TypeScript type-check for server (`tsconfig.server.json`) |
| `pnpm run lint` | Lint `firestore.rules` with ESLint (`--max-warnings=0`) |
| `pnpm run lint:workspace` | Lint `apps/` and `packages/` with Oxlint, type-aware rules included |
| `pnpm run check:style` | Verify style-layer baseline (`scripts/check-style-layer.mjs`) |
| `pnpm run check:docs` | Validate internal Markdown links and documentation structure |
| `pnpm run db:migrate` | Apply pending PostgreSQL migrations (`--dry-run` via `db:migrate:dry`) |
| `pnpm run db:drill` | Run backup/restore verification drill |

The full list, including the database, contract, accessibility and alerting scripts, is in
[CONTRIBUTING.md](CONTRIBUTING.md#commands).

---

## Testing & Quality Gates

| Command | Scope |
|---|---|
| `pnpm run test` | Vitest unit and contract tests |
| `pnpm run test:e2e` | End-to-end journey tests (`e2e/journey.mjs`) |
| `pnpm run audit:a11y` | Accessibility audit across routes (`axe-core` + Puppeteer) |
| `pnpm run contract:verify` | Verify generated OpenAPI / API contract |
| `pnpm run alerts:check` | Run operational alert checks |

---

## Documentation Navigation

Full documentation index: **[docs/README.md](docs/README.md)**

- **Architecture:** [docs/architecture/overview.md](docs/architecture/overview.md)
- **Development Setup:** [docs/development/setup.md](docs/development/setup.md)
- **API Contract:** [docs/architecture/api-contract.md](./docs/architecture/api-contract.md) & [docs/architecture/api-contract-conventions.md](./docs/architecture/api-contract-conventions.md)
- **Database & Migrations:** [docs/database/overview.md](docs/database/overview.md) & [docs/database/backup-restore.md](./docs/database/backup-restore.md)
- **Security:** [docs/security/overview.md](docs/security/overview.md) & [action-level authorization matrix](docs/security/action-level-authorization-matrix.md)
- **Testing & A11y:** [docs/development/e2e.md](./docs/development/e2e.md) & [docs/a11y/a11y-audit.md](./docs/a11y/a11y-audit.md)
- **Deployment & Ops:** [docs/deployment/overview.md](docs/deployment/overview.md) & [docs/deployment/observability.md](./docs/deployment/observability.md)

---

## Deployment Overview

The repository supports two runtime adapters:
1. **Express (`server.ts`):** Serves the Vite client and mounts shared API handlers.
2. **Vercel (`vercel.json`):** Builds the static Vite client and routes `/api/*` to serverless functions.

See [docs/deployment/overview.md](docs/deployment/overview.md) for CI/CD workflows, environment setup, and health checks (`/api/health`).

---

## Security

- Never commit `.env`, service-account JSON files, or production customer data.
- All CRM API routes require verified Firebase ID tokens and enforce workspace isolation.
- See [docs/security/overview.md](docs/security/overview.md), the [action-level authorization matrix](docs/security/action-level-authorization-matrix.md), and the [backend referential-integrity audit](docs/security/backend-referential-integrity-audit.md).
