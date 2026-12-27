# Next.js Foundation (Issue #203)

- **Purpose:** Record the version decision and the first implemented slice of the Next.js App Router foundation and shared packages.
- **Legacy-app inventory baseline:** `2c77acb` (the source tree inspected for #201; documentation-only PR #209 later merged as `ed24988`).
- **Workspace base:** PR #208 was squash-merged into main at `87a963a`. This branch is synchronized with main; the exact-head gates below still apply.
- **Status:** Foundation slice only. This is not completion of Issue #203 or the seven-application migration.

## 1. Version decision

| Package | Version | Why |
|---|---|---|
| Next.js | `16.5.3` | Current stable; requires Node `>=20.9.0` and accepts React `^19` |
| React / React DOM | `19.3.1` | Already the repository's installed React 19 |
| TypeScript | `^7.0.2` (resolved 7.1.2) | Already the repository's compiler |
| Tailwind CSS | `^4.3.3` | The design tokens contain a Tailwind v4 `@theme` block |
| Node | Next.js minimum is `>=20.9.0`; the effective repository support after #208 is `^24.15.0 || ^26.0.0` | The workspace CI uses Node 26 after the #208 base is integrated |

`next.config.ts` is typed with `NextConfig`. The App Router uses Server Components by default; a locale cookie sets the initial `lang`/`dir`, and Venture Studio persists client locale changes back to that cookie.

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
  app/page.tsx             Server Component foundation page; Venture Studio mounts auth/API/tenant/i18n providers
  app/globals.css          Tailwind v4 + @aqar/design-tokens
  postcss.config.mjs
packages/design-tokens/    @aqar/design-tokens - the canonical tokens (moved from src/styles)
packages/typescript-config/ @aqar/typescript-config - base / nextjs / library configs
packages/auth/            @aqar/auth - Firebase Auth runtime, emulator policy, the session provider and the shared LoginScreen
packages/i18n/            @aqar/i18n - the ar/en dictionaries and the locale provider
packages/tenant-context/  @aqar/tenant-context - Workspace type, TenantProvider, useTenant
packages/api-client/      @aqar/api-client - the Firestore-shaped client over /api/db, host-configured
packages/shared-utils/    @aqar/shared-utils - cross-app helpers (cn, error formatting)
packages/telemetry/       @aqar/telemetry - redacting, sink-agnostic client telemetry
packages/testing/         @aqar/testing - renderWithProviders and the test workspace
packages/contracts/       @aqar/contracts - generated DbAction list and union (from the server)
packages/ui/src/shell/     the app shell: ShellFrame, ShellBrand, ShellFooter, AppShell,
                          shellLabels and ShellLocaleSwitch, rendered by all seven
                          applications and by the legacy app (see app-shell-audit.md)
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
- `packages/contracts` now exists as a generated copy of the server action list (see §6); `@aqar/api-client` is rewired to it, the applications are not. `permissions` and `eslint-config` are still not created. Packages are created when their owning slice needs them, not to fill the tree.
- `eslint-config` is blocked: `typescript-eslint` 8.76 declares `typescript >=4.8.4 <6.1.0` and this repository runs TypeScript 7, so TS-aware linting cannot be enabled without changing the compiler (not justified here). The Next apps keep the type-check and style-layer gates until upstream supports TS 7. *Resolved by D-014: Oxlint now lints `apps/` and `packages/` (`pnpm run lint:workspace`).*
- `@aqar/telemetry` has no consumer yet: it is the contract plus a console sink, and a host wires its own sink.
- The entire `src/components/ui` design system has moved into `packages/ui`, and every old path is a transitional re-export. Consumers are unchanged; deleting those shims is a later, separate change.
- The style-layer guard now scans `packages/ui/src` as well as `src`, so class strings moved into the package stay under the same rules. The Vitest primitives guard now walks both `src` and `packages/ui/src`, with the same allowances for primitive files.
- All seven app directories exist, but they are scaffold shells; none currently owns migrated business routes or demonstrates route parity.
- `src/firebase/AuthProvider.tsx` is now a thin adapter: the session provider and `useAuth` live in `@aqar/auth` and take the host's runtime handles. The 30 existing consumers keep their import path. Server-side identity is now proven for the read and write paths by `api/_lib/dbIdentity.test.ts` (a `get` is scoped to the verified Firebase principal and ignores client-supplied workspace fields; a company write inserts under the verified principal, and a forged `workspaceId` is rejected before any row is written); `@aqar/tenant-context` remains presentation context only, not an authorization boundary.

## 5. Next slices

1. Keep the branch synchronized with current main and re-run the frozen install and full checks after base changes.
2. ~~Add server-side auth and tenant tests proving the workspace identity comes from verified server identity, never client-supplied scope.~~ Done (`api/_lib/dbIdentity.test.ts`, hermetic mocked pool): reads scope to the verified principal, writes insert under it, and forged workspace fields are rejected before any business row is written.
3. ~~Add rendered App Router RTL/LTR smoke tests, including locale-cookie behavior.~~ Done for all seven apps: `scripts/verify-next-locale-smoke.mjs` starts each production server in turn and asserts the rendered `<html>` lang/dir for the default and the `locale=en` cookie; CI runs it as `test:next-locale` after the applications build.
4. ~~Generate `packages/contracts` from `api/_lib/dbActions.ts`~~ Done: generated by `scripts/generate-contracts.mjs`, drift-guarded by `tests/contracts.test.ts` and a CI freshness step. Do not hand-maintain an action union.
5. Add per-app and shared-package production build and boundary gates as each slice is added; extract routes only with parity evidence.

## 6. Current verification status

This branch is synchronized with current main after #208's squash merge at `87a963a`; #209's route-inventory documentation is also present in main. The root package manager is pinned to pnpm 12.23.0, the Node range is `^24.15.0 || ^26.0.0`, and CI uses Node 26. The workspace contains 19 project manifests (the root, seven apps, and eleven packages). The frozen install and CI results must be checked on the current exact PR head.

The pre-sync branch head `4d6959279f805ad2d36f8b9355314947b338c2cc` had only the PR-label workflow passing. After synchronization with main, require a pnpm 12.23.0 frozen install, full CI, CodeQL, package-boundary checks, all seven app builds, and the legacy production build on the new exact head before this foundation is considered ready.

A prior local report records passing sequential production builds for all seven app shells (`pnpm --filter @aqar/<app> build`). No commit SHA was recorded for that run, so it is historical local evidence and does not establish a pass on the current head. Parallel Next builds were reported to exhaust the machine and crash Turbopack.

`apps/crm-sales` and `apps/venture-studio` each have an app-owned Vitest runner (React plugin, jsdom, thread pool). CRM Sales tests the cookie-based layout decision. Venture Studio tests Firebase session state, token-backed API configuration, authenticated workspace loading and bootstrap of a missing own workspace. The root runner excludes `apps/**`; CI runs each app's test script before its production build.

`@aqar/contracts` is generated, not hand-maintained: `pnpm run contracts:generate` copies the 143-entry server action list from `api/_lib/dbActions.ts` into `packages/contracts/src/db-actions.ts` (the `DbAction` union included). `tests/contracts.test.ts` fails on any drift from the server list, CI regenerates and fails on a dirty diff, and `api/_lib/dbActions.test.ts` still pins the server list to the `db.ts` switch — so the contract chains back to the code that answers. `@aqar/api-client` types `callApi` by `DbAction` (the root typecheck proves every action literal called from `src/services` is in the union, and a `@ts-expect-error` case in the package test pins the compile-time rejection); Venture Studio now consumes it through an auth-token-backed host runtime; route-level API migrations remain open.

The public legal surface (Privacy, Terms, Data Deletion, Data Deletion Confirmed) now lives in `@aqar/ui/legal` with the public shell, and `apps/crm-sales` serves the same four URLs with their own metadata. The legacy app keeps them through transitional re-exports, and the SEO scripts read the canonical config from the package. Four app tests render each page in the public shell.

`apps/crm-sales` serves `/login` using the shared `LoginScreen` from `@aqar/auth`, inside host providers configured from the documented `NEXT_PUBLIC_FIREBASE_*` environment variables. Venture Studio mounts the same login screen at its root, configures the token-backed API client, loads the authenticated owner's workspace through the API, and keeps locale changes in the cookie for the next server render. Its bootstrap uses the user's UID only as a record lookup key; the API derives authorization from the verified Firebase token. These runtime shells do not claim that Ideas or CRM data routes have moved; those routes still need their own parity gates.

`apps/market-research` now serves `/competitors`, `/competitors/[id]`, `/competitors/overview`, `/competitors/compare`, `/competitors/intelligence`, `/competitors/insights`, `/competitors/settings`, and `/login` on stacked PR #230. The route gates preserve loading and signed-out states, and the directory, detail, overview, compare, intelligence, insights, and settings features stay on the typed `@aqar/api-client` boundary. `createRequestSequenceGuard` and competitor labels are exposed from `@aqar/shared-utils` with transitional legacy re-exports; `@aqar/ui` exposes page-header and tab navigation subpaths explicitly. App tests cover directory, detail, overview, compare, intelligence, insights, and settings states. Import (Google Sheets), exact-head review, and cutover remain open; the Vite routes keep serving until parity gates pass.
Supporting package coverage includes `@aqar/tenant-context` (presentation context only), `@aqar/i18n` (Arabic RTL default and English LTR switch), and the Venture Studio app tests for session/API/workspace bootstrap. `api/_lib/dbIdentity.test.ts` proves server-derived workspace scoping for reads and writes; the rendered locale smoke (`test:next-locale`, in CI) proves cookie behavior over HTTP for all seven shells. Business-route parity remains open. `@aqar/telemetry` has 8 unit tests.

`apps/venture-studio` serves `/ideas` and `/login` on the stacked P3 branch (Issue #222, PR stacked on this foundation PR until it merges): the root layout mounts the host providers — Firebase session from the same `NEXT_PUBLIC_FIREBASE_*` env vars, the token-backed API client configured with the shared `markDataLayerRejection`, locale, toasts — and an `IdeasGate` mirrors the legacy shell contract (loading until `authReady`, the shared `LoginScreen` when signed out). The Ideas feature (`features/ideas`) is the legacy view rewired to shared packages: `ideaService` over `@aqar/api-client`'s typed `callApi` (the same five contract actions), and the conversion dialog's opportunity read through the same `query` action the Firestore-shaped client emits. `formatAppError` moved to `@aqar/shared-utils` and `markDataLayerRejection`/`isDataLayerRejection` to `@aqar/api-client`, both with transitional re-exports at their legacy paths. Three app tests cover the list, empty, and error states against a mocked API. The legacy `/ideas` route remains the serving owner until cutover; the Next.js route is parity evidence, not traffic.

`apps/market-research` serves `/competitors` (the directory subview) and `/login` on the next stacked P3 branch: the same host-provider pattern as Venture Studio, a `CompetitorsGate` mirroring the legacy shell contract, and the directory feature ported with its service layer (`competitorService` over the Firestore-shaped `@aqar/api-client`, audit enqueue included) rewired to shared packages. `createRequestSequenceGuard` moved to `@aqar/shared-utils` with a transitional re-export, and `@aqar/ui` gained explicit `./page-header`, `./page-header-actions`, and `./toast` subpaths. Three app tests cover listing, server-side search paging, and the empty state. The detail subview now ships at `/competitors/[id]` with its gate (back to the directory); its feature is ported with its service layer and `competitorLabels` moved to `@aqar/shared-utils` (transitional re-export at the legacy path) and `./tab-nav` added to `@aqar/ui` exports. The overview subview now ships at `/competitors/overview` with its own gate (opening a recent competitor navigates to its detail URL); its feature is ported and two app tests cover the landing totals and the empty state. Import (incl. Google Sheets), compare, intelligence, insights, and settings subviews remain on the same branch before it is undrafted; the legacy routes remain the serving owners until cutover.

Supporting package-level coverage added since: `@aqar/tenant-context` (the workspace is delivered inside the provider, `useTenant` throws outside it, the optional hook returns null) and `@aqar/i18n` (Arabic RTL by default; switching to English updates the document direction and language). These are React-context tests only. Since then, `api/_lib/dbIdentity.test.ts` proves server-derived workspace scoping for a read, and the rendered locale smoke (`test:next-locale`, in CI) proves App Router cookie behavior over HTTP for all seven applications; the §7 identity gates are evidenced for the read and write paths; business-route parity remains open. `@aqar/telemetry` has 8 unit tests.

## 7. Required completion gates for Issue #203

- Firebase auth extraction has server-side token verification tests.
- Tenant context carries presentation data only; the API derives authorization from the verified token and ignores client-supplied workspace ownership.
- Rendered App Router RTL/LTR smoke tests cover locale cookies; Venture Studio also tests locale persistence and client API/session handoff.
- Each app's tests and production build, plus package-boundary checks, pass on the exact head before it is called complete.
- All route and business-flow rows in the #201 acceptance matrix pass before cutover; the seven current shells do not claim business-feature parity.
