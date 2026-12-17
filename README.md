# AqarCode CRM

A bilingual (Arabic RTL / English LTR) multi-sector B2B CRM for managing companies, contacts, opportunities, activities, follow-ups, and spreadsheet imports.

**Frontend:** React 19, TypeScript, Vite, Tailwind CSS  
**Authentication:** Firebase Authentication  
**CRM persistence:** PostgreSQL (Neon) through the authenticated server-side data API  
**Server adapters:** Express (server.ts) and Vercel API functions

> Firebase Authentication establishes the signed-in identity. CRM records are read and written through the PostgreSQL API; the browser does not connect directly to PostgreSQL.

## Core capabilities

- **Company workspace:** company profiles, contacts, opportunities, activities, attachments, audit history, saved views, bulk actions, and table/Kanban workflows.
- **Sales pipeline:** configurable sectors and stages, opportunity outcomes, and follow-up scheduling.
- **Arabic-aware search:** normalizes Arabic alef variants, taa marbuta, yaa, diacritics, tatweel, and Arabic-Indic digits; supports common definite-article variants.
- **Spreadsheet imports:** CSV, XLSX multi-sheet workbooks, and public Google Sheets through an authenticated server-side proxy; mapping templates, duplicate resolution, import history, error reports, and undo.
- **Bilingual interface:** Arabic RTL by default and English LTR, with responsive layouts and shared UI primitives.
- **Operational API:** workspace-scoped PostgreSQL access, Firebase ID-token verification, audit records, email delivery integration, and an OpenAPI document at /api/v1/openapi.json.

## Architecture and request flow

~~~mermaid
flowchart TD
  Browser[React + Vite client] --> Auth[Firebase Authentication]
  Browser --> API[Authenticated CRM API]
  API --> Verify[Firebase ID token verification]
  Verify --> PG[(PostgreSQL / Neon)]
  API --> Mail[Resend email integration]
  Express[Express server adapter] --> API
  Vercel[Vercel API function adapters] --> API
~~~

- The client obtains a Firebase ID token and sends it as a bearer token to the CRM API.
- The API verifies the token, derives the workspace identity from the verified user, and scopes database operations to that workspace.
- SQL values are parameterized; collection/table and column names are resolved through server-side allow-lists.
- api/_lib contains shared server-side handlers used by the Express and Vercel adapters.
- src/services/pgClient.ts preserves the service layer's Firestore-like query interface while translating reads and writes to the PostgreSQL API. This is a compatibility adapter, not a direct browser-to-Firestore data path.

## Runtime and deployment

The repository currently contains two runtime adapters:

1. **Express:** server.ts serves the Vite client and mounts the shared API handlers.
2. **Vercel:** vercel.json builds the static Vite client and routes API functions through the same shared handlers.

Choose and document the canonical production target in the hosting configuration before treating both adapters as equivalent production deployments. Validate SPA deep links, authenticated API requests, database connectivity, and critical CRM workflows in the selected host. The repository CI verifies install, type-check, Firebase rules lint, tests, and the production client build; a successful build is not a substitute for a deployed smoke test.

## Local development

Use Bun with the committed bun.lock for reproducible installs:

~~~bash
bun install --frozen-lockfile
bun run dev
~~~

The Express + Vite development server listens on port 3000.

## Scripts

| Command | Responsibility |
|---|---|
| bun run dev | Start the Express + Vite development server |
| bun run build | Build the production Vite client and verify static asset delivery |
| bun run start | Start the Express server in production mode |
| bun run typecheck | TypeScript type-check (tsc --noEmit) |
| bun run lint | ESLint validation for Firebase security rules; this is not yet a full React/TypeScript ESLint pass |
| bun run test | Run Vitest unit and contract tests |
| bunx eslint firestore.rules | Lint Firebase security rules |

The production build also verifies required PWA assets, rejects stale `/src/assets/` references, and checks that fingerprinted Vite assets are emitted. The GitHub Actions workflow uses the frozen Bun lockfile and runs separate type-check and Firebase rules lint gates, tests, and the production build for pull requests and pushes to main. Full TypeScript/React ESLint coverage remains a follow-up until the required lint plugins and lockfile entries are added.

## Environment configuration

Copy .env.example to .env. Keep secrets server-side and never expose them through client-prefixed variables.

### Firebase web configuration

- VITE_FIREBASE_API_KEY
- VITE_FIREBASE_AUTH_DOMAIN
- VITE_FIREBASE_PROJECT_ID
- VITE_FIREBASE_STORAGE_BUCKET
- VITE_FIREBASE_MESSAGING_SENDER_ID
- VITE_FIREBASE_APP_ID

### Server-side configuration

- DATABASE_URL — PostgreSQL connection string; server-side only.
- FIREBASE_API_KEY — server-side Firebase Identity Toolkit verification configuration.
- APP_URL — public application URL for generated links and callbacks.
- GEMINI_API_KEY — optional AI features.
- RESEND_API_KEY, EMAIL_FROM — optional outbound email delivery.
- RESEND_WEBHOOK_SECRET — verifies incoming Resend webhook signatures.

See .env.example for the complete variable list and inline notes. Never commit .env, credentials, service-account files, or production customer data.

## Social media service

A client's page, a month of content written in the brand's voice from the market pains in the
research workbook, the owner's approval, then publishing to Facebook and Instagram, the comments and
direct messages with a drafted answer, and the month's report. Ads are read only.

Open **السوشيال ميديا** in the sidebar under **استخبارات السوق**. The parts that do not depend on Meta
(accounts, the month's plan, the writing, the approval queue) work without a connection; publishing
and answering need a connected page.

- What is built, what Meta requires before it can post, and what it deliberately does not do:
  `docs/social-media-service.md`
- Data model: `db/migrations/0011_social.sql`

## Competitor intelligence

The app carries a competitor module beside the CRM, for the vendors AqarCode sells against in the
Egyptian hotel market. Competitors are their own records, not companies: they reach the CRM only
through an explicit relationship, such as the competitor that built a hotel's website.

Open **المنافسون** in the sidebar under **استخبارات السوق**. The section holds the directory, an
overview built from real counts, the workbook import centre, a side-by-side comparison, market
intelligence (needs and pains in the market's own words), insights, and the module's settings.

Findings are suggestions: they are detected from the needs, pains and capability records already in
the database, and they stay `new` until a person approves them. Only an approved finding offers
conversion into a real opportunity, and it writes through the same path a hand-typed opportunity
does. Nothing is created automatically.

- Data model, import rules and the findings engine: `docs/competitor-intelligence.md`
- Acceptance against the brief: `docs/competitor-acceptance.md`
- Audit of the brief against what was built: `docs/competitor-brief-audit.md`
- Implementation report: `docs/competitor-final-report.md`
