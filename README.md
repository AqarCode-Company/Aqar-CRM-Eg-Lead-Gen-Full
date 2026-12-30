<div align="center">

<img src="public/icon-192.png" alt="" width="72" height="72">

# AqarCode CRM

**A bilingual business platform for real-estate companies: research, sales, proposals, delivery and growth in seven connected applications.**

Arabic (RTL) by default · English (LTR) · light and dark

[![CI](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/actions/workflows/ci.yml)
[![CodeQL](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/actions/workflows/codeql.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)
![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript 7](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)

[Quick start](#quick-start) · [Applications](#the-seven-applications) · [Live addresses](#live-addresses) · [Architecture](#architecture) · [Documentation](docs/README.md) · [Changelog](CHANGELOG.md) · [Contributing](.github/CONTRIBUTING.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dashboard-dark.jpg">
  <img src="docs/assets/dashboard-light.jpg" alt="The sales dashboard in Arabic, with sample data" width="920">
</picture>

</div>

## The seven applications

They share one sign-in provider, one navigation, one design system, one API and one database.

| Application | What people do there |
| --- | --- |
| [`market-research`](apps/market-research) | Track competitors, import and compare them, keep the evidence, run research projects |
| [`venture-studio`](apps/venture-studio) | Discover opportunities, evaluate ideas and convert them |
| [`solution-studio`](apps/solution-studio) | Turn a need into a solution: brief, requirements, risks, features and blueprint |
| [`commercial-hub`](apps/commercial-hub) | Price websites, issue proposals, and let the client accept from a private link |
| [`crm-sales`](apps/crm-sales) | Companies, contacts, prospects, opportunities, activities and follow-ups |
| [`delivery-success`](apps/delivery-success) | Projects, onboarding, milestones and deliverables after the sale |
| [`growth-operations`](apps/growth-operations) | Campaigns, social, channels, imports, workflows, jobs, the AI assistant and settings |

## Live addresses

Open everything from the one address, **https://aqar-crm-eg.vercel.app**: one sign-in opens all seven applications, and each application answers under its own paths there. Each application also has its own Vercel host; opening it moves the browser to the same screen on the one address.

| Application | Name | Open it (one address) | Its own Vercel host |
| --- | --- | --- | --- |
| `crm-sales` | CRM & Sales | https://aqar-crm-eg.vercel.app/ | https://aqar-crm-eg.vercel.app |
| `market-research` | Market Research | https://aqar-crm-eg.vercel.app/competitors | https://aqar-market-research.vercel.app |
| `venture-studio` | Venture Studio | https://aqar-crm-eg.vercel.app/venture-studio | https://aqar-venture-studio.vercel.app |
| `solution-studio` | Solution Studio | https://aqar-crm-eg.vercel.app/solution-studio | https://aqar-solution-studio.vercel.app |
| `commercial-hub` | Commercial Hub | https://aqar-crm-eg.vercel.app/commercial-hub | https://aqar-commercial-hub.vercel.app |
| `delivery-success` | Delivery & Success | https://aqar-crm-eg.vercel.app/delivery-success | https://aqar-delivery-success.vercel.app |
| `growth-operations` | Growth & Operations | https://aqar-crm-eg.vercel.app/growth-operations | https://aqar-growth-operations.vercel.app |
| `api` | API (no screens) | https://aqar-crm-eg.vercel.app/api | https://api-aqar-crm.vercel.app |

The hosts come from `APP_HOSTS` in `packages/ui/src/shell/apps.ts` and `API_HOST` in `apps/crm-sales/zones.ts`; `tests/one-address.test.ts` fails when this table and those maps disagree.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    Apps["Seven Next.js apps<br/><code>apps/*</code>"]
    Shared["Shared packages<br/><code>packages/*</code>"]
  end
  Apps --- Shared
  Apps -- "Firebase ID token" --> API["One API<br/><code>api/</code> · <code>server.ts</code>"]
  API --> PG[("PostgreSQL<br/>schema <code>crm</code>")]
  API --> Ext["Gemini · Resend · Meta · Google Sheets"]
```

- **The browser never reaches the database.** Every read and write goes through the API, which takes the workspace from the verified identity and never from the request.
- **One backend, two adapters.** The handlers in `api/_lib` run as Vercel functions and under Express, so there is one implementation.
- **One design system.** Tokens live in `packages/design-tokens`, components in `packages/ui`. A screen holds no literal colour, size or spacing.

More in the [architecture overview](docs/architecture/overview.md).

## Quick start

You need Node.js 24.15 or 26, [pnpm](https://pnpm.io) 12, a PostgreSQL 16 database and a Firebase project with Authentication.

```bash
pnpm install --frozen-lockfile
cp .env.example .env        # DATABASE_URL and the Firebase values
pnpm run db:migrate         # create the schema
pnpm run dev                # the API, on http://localhost:3000
```

Then start an application beside it:

```bash
NEXT_E2E_API_ORIGIN=http://localhost:3000 pnpm --filter @aqar/crm-sales dev --port 3105
```

No database or Firebase project at hand? `scripts/rig-up.sh` starts a disposable stack with sample data. [The local rig](docs/development/dev-rig.md) explains it, and [CONTRIBUTING.md](.github/CONTRIBUTING.md) has every command.

## Repository

```text
apps/          the seven Next.js applications
packages/      ui, design-tokens, auth, api-client, contracts, i18n, permissions and more
api/           the API: Vercel functions, and the shared handlers in api/_lib
server.ts      the same API under Express, for local work
db/            versioned SQL migrations (0000–0075), each with a rollback
e2e/ tests/    browser journeys, and unit and contract tests
scripts/       checks, generators, seeds and the local rig
docs/          documentation, indexed in docs/README.md
.agents/       skills that coding agents follow, routed from AGENTS.md
```

## Quality

Every pull request runs type checks, lint, the unit and database suites on PostgreSQL 16, a replay of all migrations, and browser journeys. `main` is protected by CI and CodeQL. Before you push:

```bash
pnpm run typecheck && pnpm run typecheck:server && pnpm run lint:workspace && pnpm run test
```

## Learn more

| | |
| --- | --- |
| **Build** | [Contributing](.github/CONTRIBUTING.md) · [API contract](docs/architecture/api-contract.md) · [Database](docs/database/overview.md) |
| **Run** | [Deployment and rollback](docs/deployment/overview.md) · [Observability](docs/deployment/observability.md) · [Backup and restore](docs/database/backup-restore.md) |
| **Trust** | [Security policy](.github/SECURITY.md) · [Security overview](docs/security/overview.md) · [Accessibility](docs/a11y/statement.md) |
| **Plan** | [General plan](docs/architecture/general-plan.md) · [Execution backlog](docs/architecture/execution-backlog.md) · [Decisions](docs/decisions/decision-log.md) |

Licensed under the terms in [LICENSE](LICENSE).
