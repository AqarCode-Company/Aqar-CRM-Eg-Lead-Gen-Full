---
name: workspace-architecture
description: Decide where code lives in the Aqar CRM workspace - app, shared package, central backend or database - and hold the current-versus-target stack contract that every other skill points at.
---
# Workspace Architecture

## Purpose and scope

Owns placement and the stack contract: which app, package or layer a file belongs to, what may import what, and which stack statement is current. It does not own the journey a screen belongs to (`frontend-product-flow-architect`), the schema (`database-schema-design`), or the deployment that follows (`devops-vercel`).

## When to activate

Use for: adding or moving a route, screen, component, service, type, config or dependency; creating a workspace package; changing build, environment or deployment configuration; deciding whether something belongs to an app, a package, the central backend, the database or a public surface; reviewing a PR that crosses those lines. For journey and screen design use `frontend-product-flow-architect`; for database placement use `neon-postgres`.

## Required investigation

1. Read the stack contract below and its phase gate; the tree, not the paragraph, decides what is current.
2. Read `pnpm-workspace.yaml` and the root `package.json` for what the workspace actually is today.
3. Read the two nearest existing modules of the kind you are placing, and follow their shape.
4. For a cross-boundary import, check the dependency direction the contract allows before adding it.
5. For a new package, check whether an existing one already owns the capability.

## Engineering principles

- **Placement follows dependency direction**, and the direction only points one way: app to shared package to backend, never back.
- **A package exists to be shared, not to be tidy.** One consumer is a folder; two consumers with the same contract is a package.
- **The stack is read from the tree.** Every stack statement is labelled `current`, `after #202` or `after #203` and dated with the commit it was checked against.
- **Duplication across apps is the failure this contract exists to prevent**: one shell, one token set, one component library, one contract.
- **A move is not a redesign.** Moving a file does not license changing its behaviour.

## Stack contract and the phase gate

The migration tracked by #200 replaces the stack in place, phase by phase. Two states exist at once, and no skill, document or brief may present one as the other.

| | Current, governs today | Target, governs after its phase lands |
|---|---|---|
| Frontend | React 19 + Vite SPA: `src/App.tsx` route registry, `index.html`, `vite.config.ts` | Next.js App Router, one app per business journey under `apps/` (#203) |
| Package manager | pnpm: `packageManager` `pnpm@12.23.0`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `pnpm <script>` (flipped from Bun in #202, `87a963a`) | pnpm, unchanged; the workspace file grows one entry per app as apps land |
| Backend | Express `server.ts` plus `api/` adapters over shared `api/_lib` handlers | the same central backend; Next apps reach it through contracts |
| Layout | one root application | `apps/<journey>/`, `packages/<capability>/`, `backend/`, `database/`, `infrastructure/` |
| Deploy | one Vercel project (`vercel.json`) | one app, one Vercel project, central API preserved (D-009, 2026-12-22) |

Rules that follow from having two states:

- **The tree decides.** Read `package.json`, the lockfile, `pnpm-workspace.yaml`, `apps/`, `packages/`, `src/` and `vercel.json` before saying which state you are in. If a skill, document or task brief describes a state the tree is not in, the tree wins: correct the skill through `skill-maintenance` and say so in the summary.
- **Date the claim.** A statement about the stack names its phase (`current`, `after #202`, `after #203`). A bare present tense goes stale within a week and is how a document starts lying.
- **Never present the target as implemented.** A Next.js app that does not exist is proposed. A pnpm command no lockfile supports does not run.
- **One phase per PR.** #201 inventory, #202 pnpm, #203 Next foundation, then per-app extraction. A PR that mixes phases cannot be reviewed for feature parity.

Phase evidence, re-recorded at 2026-12-21, main `87a963a` (the #202 squash): pnpm, with `pnpm-lock.yaml` and `pnpm-workspace.yaml` as the only lockfile and workspace file, `packageManager` `pnpm@12.23.0`, `engines` `^24.15.0 || ^26.0.0`, no `bun.lock`, four workflows on Node 26 through `pnpm/action-setup`, and Dependabot on the npm ecosystem. The frontend has not moved: `src/App.tsx` is still the route registry, `vercel.json` still deploys a single project, and there is no `apps/` or `packages/`.

This entry supersedes the first one, taken at `2c77acb`, where the same tree ran on Bun (`bun.lock`, `bun run`). The package manager flipped at `87a963a`; the frontend is due at #203. Keep the earlier entry when you re-record rather than overwriting it, so the flip stays dated, and never carry a paragraph forward without re-reading the tree.

## Implementation guidelines

### Placement rules

- **App** (`apps/<journey>/`) — routes, screens, feature modules and UI that serve one business responsibility only. Venture Studio, Market Research, Solution Studio, Commercial Hub, CRM & Sales, Delivery & Success, Growth & Operations.
- **Shared package** (`packages/<capability>/`) — a capability two or more apps need with one implementation: auth/session, tenant context, API client, contracts, permissions, i18n, telemetry, design tokens, UI primitives, testing utilities, lint and TypeScript config.
- **Central backend** — anything that must be enforced server-side: identity, authorization, validation, SQL, provider calls, webhooks, jobs. A Next.js route handler is an adapter over the central contract; it does not become a second source of business truth.
- **Token verification and authorization have one server-side owner.** The central API verifier in `api/_lib` verifies Firebase ID tokens on every request and derives workspace identity from the verified principal. `packages/auth` manages client-side Firebase session state; `packages/tenant-context` carries UI context only. Neither shared package verifies tokens or grants authorization. Every app calls the central API and must not implement a second verifier, claim check or permission decision.
- **Database** — schema, migrations and the integrity audits stay in `db/` and `scripts/`. No app owns a table.
- **Public and legal surface** — privacy, terms and data deletion keep working URLs. A move preserves the path or ships a redirect, never a silent 404.

Tests live with what they test: a package's tests inside the package, app parity tests inside the app, cross-tenant isolation in the database suites.

Two questions place anything ambiguous: if you cannot name the second app that needs it, it is app code, not a package. If you cannot name the single app that owns it, it is package or backend code.

### Package rules

- Explicit public exports only: an `exports` map or a single `index.ts`. No deep imports into another package's internals, and no imports of an app's source from anywhere.
- One direction: app → package → contracts. No package imports an app; no app imports another app. `contracts` holds wire types shared by frontend and backend and imports neither.
- No cycles. Add the dependency-graph check the repository actually runs before trusting a graph you drew by hand.
- Each package states its owner, its public API, its tests and its versioning stance (internal-only or published).
- Config packages (`eslint-config`, `typescript-config`) export configuration, never runtime code.

### Deployment consequences (one project, D-009)

The seven journeys ship as one app in one Vercel project, so the consequences are the opposite of seven deployments:

- One build command, one environment set, one auth callback and one origin. There is no second origin to share a cookie domain with, and no app may assume one exists.
- A change inside one app rebuilds the whole app, because there is one build. The selective-invalidation question does not arise at the deployment level.
- Cross-app navigation stays in-origin, still with validated return URLs: no open redirect, no token in a query string.
- Preview and production stay separate. A preview host is never registered as a production auth callback.
- The topology, its reasons and the switchover belong to `devops-vercel`; this skill only states what placement has to respect.

### Parity and ownership

- Every route, screen, service, API action, integration and test has exactly one destination: an app, a package, the central backend, or the documented public/legal surface. #201 owns the inventory; this skill owns the rule that nothing ends up without a destination.
- One owner per aggregate. `Company` stays canonical and no app grows a second client or customer organization table.
- Cross-app reads go through contracts; cross-app writes go through the owning domain's command. No app writes another domain's tables.
- Workspace identity is derived on the server by the single verifier from the verified token, never from a client field, a header or a URL segment, and never by `packages/tenant-context`.

### The contracts package (target, after #203)

**Current baseline:** `scripts/generate-api-contract.mjs` reads `api/_lib/db.ts` and writes `docs/architecture/api-contract.json` and `docs/architecture/api-contract.md`. The existing `contract:verify` runs `scripts/verify-api-contract.mjs` against a live app and auth emulator to check API behavior; it does not regenerate or diff generated artifacts, and no workflow under `.github` invokes it. Do not treat it as a CI drift gate. The target gap is both a typed contract package for apps to compile against and a deterministic source-drift check wired into CI.

- **Generate, never hand-write.** `packages/contracts` is produced from the same source as `docs/architecture/api-contract.json`, so there is one description of the API and two consumers of it. A hand-maintained interface in the package reintroduces exactly the drift `generate-api-contract.mjs` was written to end.
- **Types only, no runtime.** The package exports action names, input types and status unions. It imports no React, no Express, no database client and no app code, so any consumer can import it without pulling in a runtime.
- **Add a deterministic drift check.** After `packages/contracts` exists, add or explicitly rework a check that regenerates/compares both the documentation and package outputs against `api/_lib/db.ts`, then wire that check into CI. Keep the current live API behavior probe distinct unless its implementation is deliberately changed and verified to cover source drift too.
- **Publish before consuming.** A contract change ships in the package first, and an app moves to it in its own change. A breaking shape keeps the old one alongside until every consumer has moved, and a contract change and seven app rewrites are never one unreviewable step.
- **An app never keeps a private copy.** A local interface that "roughly matches" the response is the drift this package exists to prevent; if a field is missing, the contract is incomplete and gets fixed at the source.
- **What makes it real:** `packages/contracts` exists, a deterministic check detects stale generated docs and package output against the API source and runs in CI, and at least one app imports a type from the package. The check's command name is not evidence; inspect its implementation and workflow wiring.

## Anti-patterns

- A `shared/`, `lib/` or `utils/` folder inside an app that re-implements auth, the API client, permissions, i18n or design tokens. This is the duplication #200 forbids.
- Cross-app relative imports such as `../../crm-sales/src/...`.
- A package that exists to hold one helper one app uses.
- Moving backend files into an app because the folder looked tidy, or moving `api/_lib` handlers before their contract is published.
- "Temporarily" copying a contract instead of publishing it.
- A second token verifier or permission check inside an app, including a small local helper that decodes the token to read the workspace.
- Writing the target architecture into a skill or document as though the tree already had it.

## Security considerations

- A shared package is a supply-chain surface: one dependency added there ships to every app, so it is reviewed once and pinned.
- A package that carries server code is a leak waiting to happen; server-only modules never enter a package the client imports.
- `packages/auth` holds client session state and `packages/tenant-context` holds UI context; neither verifies a token or decides a workspace, and a placement that gives either that job is a security change.
- A workspace boundary that lets one app import another app's internals is a boundary in name only.

## Testing and validation

- The contract is checked against the tree: `pnpm-workspace.yaml`, the root `package.json`, the workflow files and the directory layout.
- A new package is proved by its first consumer building and its own test project running.
- A move is proved by the parity record, not by the new location compiling.
- Report which statement you verified and at which commit; a stack claim without a date is a claim to check.

## Definition of done

- The placement is stated, with the dependency direction that allows it.
- Any stack statement the change touches is labelled and dated, and the earlier statement is kept rather than overwritten.
- No duplicated token, component, contract or config was introduced across apps.
- A new package has two consumers or a written reason to exist, and its own build and tests.
- What remains target rather than current is named.

- Placement named and justified, dependency direction checked, no cycle, no cross-app import.
- Tests: the package's own tests, an app parity test for a moved screen, and any isolation test the change touches.
- The phase named in the PR and in every stack statement the change adds.
- `node scripts/generate-skills-index.mjs` run when a skill changed, `check:skills-index` and `check:docs` pass.
- What remains unverified is listed explicitly, not implied by silence.

## Related skills

`frontend-product-flow-architect` for journeys and screens, `backend-api` for the central API, `devops-vercel` for deployment, `testing-quality` for where tests live, `database-schema-design` for the data layer.
