---
name: testing-quality
description: Choose verification using Aqar CRM Vitest, PostgreSQL integration, Puppeteer, axe, and TypeScript tools.
---
# Testing and Quality
Match checks to the changed layer. Use existing Vitest, PostgreSQL integration, Puppeteer E2E, axe accessibility and TypeScript tooling; do not add Playwright without an approved migration. Prefer the narrowest meaningful existing check. Use synthetic data and isolated databases. Tenant/security changes need applicable negative PostgreSQL cases; UI changes should cover loading, empty/error states, keyboard, RTL/LTR and responsive behavior. Common commands: npm run test, test:postgres, test:e2e, audit:a11y, typecheck, typecheck:server, check:docs, build. Report exact checks run and blockers; never use production credentials/data.
