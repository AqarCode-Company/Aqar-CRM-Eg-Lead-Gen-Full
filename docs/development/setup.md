# Development Setup

- **Status:** Implemented
- **Audience:** Developers, Contributors

## Prerequisites

- **Node.js** 20+ and **pnpm** (`pnpm-lock.yaml` is committed for CI)
- **PostgreSQL** instance (local or Neon)
- **Firebase** project with Authentication enabled

## Installation

```bash
# Recommended (matches CI):
pnpm install --frozen-lockfile

# Alternative with npm:
npm install --legacy-peer-deps
```

> [!NOTE]
> If using `npm`, `--legacy-peer-deps` is currently required due to an optional peer dependency range between `esbuild` and `vite`.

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
