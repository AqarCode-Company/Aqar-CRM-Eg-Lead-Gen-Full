# Next.js Foundation (Issue #203)

- **Purpose:** Record the version decision and the first implemented slice of the Next.js App Router foundation and shared packages.
- **Legacy-app inventory baseline:** `2c77acb` (the source tree inspected for #201; documentation-only PR #209 later merged as `ed24988`).
- **Workspace base:** PR #208 head `9b4e1819326716927305c84e0bb1209b03609f25`; this PR is stacked on #208, which remains a required merge dependency.
- **Status:** Foundation slice only. This is not completion of Issue #203 or the seven-application migration.

## 1. Version decision

| Package | Version | Why |
|---|---|---|
| Next.js | `16.5.3` | Current stable; requires Node `>=20.9.0` and accepts React `^19` |
| React / React DOM | `19.3.1` | Already the repository's installed React 19 |
| TypeScript | `^7.0.2` (resolved 7.1.2) | Already the repository's compiler |
| Tailwind CSS | `^4.3.3` | The design tokens contain a Tailwind v4 `@theme` block |
| Node | Next.js minimum is `>=20.9.0`; the effective repository support after #208 is `^24.15.0 || ^26.0.0` | The workspace CI uses Node 26 after the #208 base is integrated |

`next.config.ts` is typed with `NextConfig`. The App Router uses Server Components by default; `cookies()` is the only dynamic read in the shell, so a locale cookie decides `lang`/`dir`.

## 2. Implemented structure

```
apps/venture-studio/       @aqar/venture-studio - Next.js App Router shell (application 01)
apps/market-research/      @aqar/market-research - shell (application 02)
apps/solution-studio/      @aqar/solution-studio - shell (application 03)
apps/commercial-hub/       @aqar/commercial-hub - shell (application 04)
apps/crm-sales/            @aqar/crm-sales - Next.js App Router shell (application 05)
apps/delivery-success/     @aqar/delivery-success - shell (application 06)
apps/growth-operations/    @aqar/growth-operations - shell (application 07)
  app/layout.tsx           RTL/LTR from the locale cookie, metadata, design tokens
  app/page.tsx             Server Component foundation page
  app/globals.css          Tailwind v4 + @aqar/design-tokens
  postcss.config.mjs
packages/design-tokens/    @aqar/design-tokens - the canonical tokens (moved from src/styles)
packages/typescript-config/ @aqar/typescript-config - base / nextjs / library configs
packages/auth/            @aqar/auth - Firebase Auth runtime, emulator policy and the session provider
packages/i18n/            @aqar/i18n - the ar/en dictionaries and the locale provider
packages/tenant-context/  @aqar/tenant-context - Workspace type, TenantProvider, useTenant
packages/api-client/      @aqar/api-client - the Firestore-shaped client over /api/db, host-configured
packages/shared-utils/    @aqar/shared-utils - cross-app helpers (cn)
packages/telemetry/       @aqar/telemetry - redacting, sink-agnostic client telemetry
packages/testing/         @aqar/testing - renderWithProviders and the test workspace
packages/ui/              @aqar/ui - the design system: Primitives, Controls, DataWorkspace,
                          Layout, Choice, fields, PageHeader, Form, TabNav, Tooltip, motion,
                          Toast, WebsiteLink, formatting and focus management
scripts/check-package-boundaries.mjs
tests/package-boundaries.test.ts
```

The legacy Vite app stays deployable: `src/index.css` imports `@aqar/design-tokens/tokens.css`, and the style-layer guard now reads the token file from its package location.

## 3. Boundary rules (enforced)

`pnpm run check:boundaries` fails when:

- an application imports another application;
- a package imports an application;
- a workspace package is imported without being declared in the importer's `package.json`;
- an import uses a subpath the target does not export;
- a relative import escapes into another workspace package or app.

Five fixture tests pin the guard, including a dynamic import of a non-exported package subpath.

## 4. What this slice does not do

- It does not migrate any CRM route or component; the legacy Vite app remains the product. All seven app directories have foundation shells only; existing business routes and flows remain in the Vite app.
- It does not create `contracts`, `permissions` or `eslint-config`. Packages are created when their owning slice needs them, not to fill the tree.
- `eslint-config` is blocked: `typescript-eslint` 8.76 declares `typescript >=4.8.4 <6.1.0` and this repository runs TypeScript 7, so TS-aware linting cannot be enabled without changing the compiler (not justified here). The Next apps keep the type-check and style-layer gates until upstream supports TS 7.
- `@aqar/telemetry` has no consumer yet: it is the contract plus a console sink, and a host wires its own sink.
- The entire `src/components/ui` design system has moved into `packages/ui`, and every old path is a transitional re-export. Consumers are unchanged; deleting those shims is a later, separate change.
- The style-layer guard now scans `packages/ui/src` as well as `src`, so class strings moved into the package stay under the same rules. The Vitest primitives guard now walks both `src` and `packages/ui/src`, with the same allowances for primitive files.
- All seven app directories exist, but they are scaffold shells; none currently owns migrated business routes or demonstrates route parity.
- `src/firebase/AuthProvider.tsx` is now a thin adapter: the session provider and `useAuth` live in `@aqar/auth` and take the host's runtime handles. The 30 existing consumers keep their import path. The shared auth and tenant packages are not yet proven by new App Router auth/tenant tests; `@aqar/tenant-context` is presentation context only, not an authorization boundary.

## 5. Next slices

1. Rebase this stack on #208's approved head; re-resolve and freeze the workspace lockfile on the final tree.
2. Add server-side auth and tenant tests proving the workspace identity comes from verified server identity, never client-supplied scope.
3. Add rendered App Router RTL/LTR smoke tests, including locale-cookie behavior.
4. Generate `packages/contracts` from `api/_lib/dbActions.ts`; do not hand-maintain an action union.
5. Add per-app and shared-package production build and boundary gates as each slice is added; extract routes only with parity evidence.

## 6. Current verification status

This branch now includes #208's current head. The root package manager is pinned to pnpm 12.23.0, the Node range is `^24.15.0 || ^26.0.0`, and CI uses Node 26. The lockfile combines #208's resolved package graph with this workspace's project importers. The workspace now contains 18 project manifests (the root, seven apps, and ten packages). A frozen install and exact-head CI have not been verified for the current head.

Current PR head: `658431ed74637fcf7b50978af21ee50b42ff5d76`. GitHub Actions shows only the PR-label workflow passing on this exact head; CI and CodeQL have not run because this PR targets the non-main #208 branch. A pnpm 12.23.0 frozen install is also unverified; the local environment has pnpm 12.14.0 and could not resolve the 12.23.0 binary from the npm registry. After #208 is approved and merged, retarget this PR to `main` and require a frozen install, full CI, CodeQL, all seven app builds, and the legacy production build to pass.

A prior local report records passing sequential production builds for all seven app shells (`pnpm --filter @aqar/<app> build`). No commit SHA was recorded for that run, so it is historical local evidence and does not establish a pass on the current head. Parallel Next builds were reported to exhaust the machine and crash Turbopack.

`apps/crm-sales` has its own Vitest runner (`vitest.config.ts`, React plugin, jsdom, thread pool). `app/layout.test.tsx` proves the layout renders Arabic RTL with no cookie and English LTR when the locale cookie is `en` (the `next/headers` cookie source is mocked), and renders the foundation page. This covers the locale-cookie decision at the layout-function level, not a full HTTP App Router render, and only for one app. The root runner excludes `apps/**` so each application owns its environment.

Supporting package-level coverage added since: `@aqar/tenant-context` (the workspace is delivered inside the provider, `useTenant` throws outside it, the optional hook returns null) and `@aqar/i18n` (Arabic RTL by default; switching to English updates the document direction and language). These are React-context tests only: they do **not** prove server-derived workspace identity or rendered App Router locale-cookie behavior, so the gates in §7 remain open. `@aqar/telemetry` has 8 unit tests.

## 7. Required completion gates for Issue #203

- Firebase auth extraction has server-side token verification tests.
- Tenant-context tests prove workspace identity is derived from verified server identity, not from a client-supplied workspace ID.
- Rendered App Router RTL and LTR smoke tests cover locale-cookie behavior.
- Each app/package has a passing production build and boundary check on the exact head before it is called complete.
- All route and business-flow rows in the #201 acceptance matrix pass before cutover; the seven current shells do not claim business-feature parity.
