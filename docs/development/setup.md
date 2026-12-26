# Development Setup

- **Status:** Implemented
- **Audience:** Developers, Contributors

## Prerequisites

- **Node.js** 24.15.x or 26.x and **pnpm** (`pnpm-lock.yaml` is committed for CI)
- **PostgreSQL** instance (local or Neon)
- **Firebase** project with Authentication enabled

## Installation

```bash
pnpm install --frozen-lockfile
```


## Environment Configuration

1. Copy `.env.example` to `.env`.
2. Configure Firebase web variables (`VITE_FIREBASE_*`) and server variables (`DATABASE_URL`, `FIREBASE_API_KEY`, `APP_URL`).
3. Optional integrations: `GEMINI_API_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `RESEND_WEBHOOK_SECRET`.

## Running Locally

```bash
# Apply database migrations
pnpm run db:migrate

# Start Express + Vite dev server on port 3000
pnpm run dev
```

## Verification Commands

- `pnpm run typecheck` — TypeScript check for client
- `pnpm run typecheck:server` — TypeScript check for server
- `pnpm run lint` — ESLint for `firestore.rules`
- `pnpm run lint:workspace` — Oxlint for `apps/` and `packages/`
- `pnpm run check:style` — Style-layer baseline check
- `pnpm run check:docs` — Internal Markdown link & structure check
- `pnpm run check:db-schema` — Compare `src/types/crm.ts` with the live columns (needs `DATABASE_URL`)
- `pnpm run test` — Vitest unit and contract tests
- `pnpm run test:postgres` — Tenant-boundary suite (needs `TENANT_BOUNDARY_TEST_DATABASE_URL`)
- `pnpm run contract:verify` — Assert the running app matches the API contract (needs the rig)
- `pnpm run build` — Full production build + asset verification

The complete list, including the database, migration, accessibility and alerting scripts, is in
[CONTRIBUTING.md](../../CONTRIBUTING.md#commands).
