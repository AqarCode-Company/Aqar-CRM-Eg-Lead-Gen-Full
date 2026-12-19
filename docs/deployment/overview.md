# Deployment Overview

- **Status:** Implemented
- **Audience:** DevOps, Release Engineers

## Runtime Adapters

1. **Express (`server.ts`):** Serves the built Vite client and mounts shared API handlers. Start with `npm run start` (`NODE_ENV=production tsx server.ts`).
2. **Vercel (`vercel.json`):** Builds the static Vite client and routes `/api/*` to serverless functions in `api/`.

## CI/CD Workflows (`workflows/`)

- `workflows/ci.yml` — Runs install (`bun install --frozen-lockfile`), type-check, Firebase rules lint, Vitest tests, and production build.
- `workflows/e2e.yml` — Runs end-to-end journey tests (`e2e/journey.mjs`).

## Health Checks & Monitoring

- Health endpoint: `GET /api/health` (`api/health.ts`).
- Operational observability: see [Observability](../observability.md).
