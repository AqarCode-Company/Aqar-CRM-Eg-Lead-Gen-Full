# Development Setup

- **Status:** Implemented
- **Audience:** Developers, Contributors

## Prerequisites

- **Node.js** 24.12+ and **pnpm** 12 — `pnpm-lock.yaml` is committed for CI
- **PostgreSQL** instance (local or Neon)
- **Firebase** project with Authentication enabled

## Installation

```bash
# Matches CI: corepack provides the pnpm version pinned in package.json
corepack enable
pnpm install --frozen-lockfile
```

> [!NOTE]
> pnpm blocks dependency install scripts by default. The three this repository needs are approved
> with their reasons in `pnpm-workspace.yaml`; an install that fails on an unlisted build script is a
> prompt to review that package, not to approve everything.

## Environment Configuration

1. Copy `.env.example` to `.env`.
2. Configure Firebase web variables (`VITE_FIREBASE_*`) and server variables (`DATABASE_URL`, `FIREBASE_API_KEY`, `APP_URL`).
3. Optional integrations: `GEMINI_API_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `RESEND_WEBHOOK_SECRET`.

## Running Locally

```bash
# Apply database migrations
npm run db:migrate

# Start Express + Vite dev server on port 3000
npm run dev
```

## Verification Commands

- `npm run typecheck` — TypeScript check for client
- `npm run typecheck:server` — TypeScript check for server
- `npm run lint` — ESLint for `firestore.rules`
- `npm run check:style` — Style-layer baseline check
- `npm run check:docs` — Internal Markdown link & structure check
- `npm run check:db-schema` — Compare `src/types/crm.ts` with the live columns (needs `DATABASE_URL`)
- `npm run test` — Vitest unit and contract tests
- `npm run test:postgres` — Tenant-boundary suite (needs `TENANT_BOUNDARY_TEST_DATABASE_URL`)
- `npm run contract:verify` — Assert the running app matches the API contract (needs the rig)
- `npm run build` — Full production build + asset verification

The complete list, including the database, migration, accessibility and alerting scripts, is in
[CONTRIBUTING.md](../../CONTRIBUTING.md#commands).
