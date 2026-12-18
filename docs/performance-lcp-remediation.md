# Production LCP Remediation — PR #108

## Objective
Remediate the reported production Largest Contentful Paint regression without weakening authentication, workspace isolation, correctness, accessibility, RTL/LTR behavior, or route functionality.

Reported trace: LCP 5,754 ms; element render delay 5,448 ms; one /api/db/get request around 1.7 s TTFB; main-thread compilation/execution; IBM Plex Arabic font discovered around 5.6 s. These are investigation leads, not proof of root cause. Establish a repeatable baseline and attribute time to browser scheduling, auth, API, database, fonts, and rendering.

## 1. Instrument and reproduce
- Capture production-like cold and warm navigations to Opportunities and the default route.
- Record LCP element, TTFB, resource load delay/duration, element render delay, CLS, INP/TBT, JS transfer/parse/evaluate, request count/waterfall, and cache headers.
- Test first visit, authenticated reload, warm navigation, new workspace, and seeded/large workspace.
- Add safe server timing for authentication, pool acquisition, SQL duration, row count, and handler duration. Never log tokens, PII, SQL parameters, or record contents.
- Exclude browser extensions from the primary baseline; report their overhead separately.

## 2. API and database critical path
- Trace /api/db/get and /api/db/query through Firebase token verification, Neon pool acquisition, workspace checks, schema metadata lookups, SQL execution, serialization, and transfer.
- Remove avoidable sequential DB round trips from read paths. Read endpoints must not upsert users/workspaces as a side effect; preserve workspace provisioning in an explicit authenticated bootstrap/write path and retain tenant scoping on every SQL query.
- Audit workspace bootstrap for repeated get calls and sequential dependencies. Reduce redundant reads while preserving first-run seeding, idempotency, and concurrent first-login safety.
- Measure reference-data fan-out and consolidate only where it demonstrably reduces latency without changing response contracts.
- Review query plans and indexes for measured hot reads; use bounded projections, aggregates, pagination, and indexes based on evidence.
- Add request coalescing or short-lived caching only for immutable/reference data with workspace scoping, explicit invalidation, and no stale authorization/business-state leakage.
- Add tests for tenant isolation, first-login bootstrap, seed idempotency, parallel first-login races, query correctness, and errors.

## 3. Render useful content earlier
- Audit authenticated bootstrap. Current code awaits ensureWorkspaceAndSeed() and then fetchReferenceData() before mounting AppShell and the route.
- Identify the minimum data needed to render the shell/header and stable route loading state. Do not block first useful paint on unrelated dashboard, notification, or global reference data.
- Separate shell readiness from route-data readiness where safe. Never render private records before authenticated state is established.
- Start independent requests concurrently only when there is no data dependency. Reference seeding must remain ahead of reads that require seeded records.
- Use route-level loading boundaries and layout-stable skeletons instead of a global spinner.
- Preserve direct route navigation and reload behavior.

## 4. JavaScript and main-thread work
- Inspect production bundle composition and identify actual initial-entry contributors, especially Firebase, Motion, icons, charts, spreadsheet parsing, and Opportunities-only dependencies.
- Preserve route-level lazy loading; move dependencies behind route boundaries when they are not needed for shell/first route.
- Add manual chunk boundaries only when measured to improve the waterfall; avoid duplicated React/runtime modules.
- Audit icon imports and large utility imports for tree-shaking.
- Reduce synchronous startup work, expensive render derivations, and long tasks. Defer non-critical/below-fold widgets until after useful paint or user intent.
- Add bundle-size reporting/budgets with a documented baseline and regression threshold.

## 5. Fonts, CSS, and assets
- Verify deployed font URLs, status/content types, cache headers, transfer sizes, initiator timing, and actual face/weight/subset used by the LCP text.
- Ensure preload matches the exact font face used; avoid duplicate or unused preloads and preloading every weight.
- Keep font-display: swap and metric-compatible fallbacks; text must not wait for font download.
- Prefer parser-discoverable static preload links when locale is deterministic. When locale is storage-selected, validate early locale resolution and preload timing.
- Do not add same-origin preconnect as a substitute for fixing discovery. Add cross-origin preconnect only when a measured external origin is on the critical path.
- Audit critical CSS and render-blocking resources; preserve current architecture unless measurements prove a split helps.
- Verify immutable caching for hashed assets and conservative/no-cache behavior for HTML.

## 6. Verification and acceptance
- Run typechecks, lint, unit/contract/integration tests, security checks, migrations, and production build.
- Verify deployed Chromium build with cold/warm cache, Arabic RTL and English LTR, desktop/mobile widths.
- Verify reduced motion, keyboard navigation, auth/session transitions, direct Opportunities route, empty/error states, and no console/network errors.
- Attach before/after traces and bundle/network evidence from the same environment and scenario.
- Target LCP <= 2,500 ms at p75 for the agreed representative production profile. Report p50/p75 and sample count; never claim this from one local run.
- Keep PR Draft until browser evidence and required checks are available.

## Guardrails
- No speculative SSR migration or API response preload: link preload cannot safely preload authenticated user-scoped API data.
- No public caching of private CRM responses.
- No weakening of Firebase authentication, verified-email requirements, workspace scoping, or demo read-only behavior.
- No broad query cache without write invalidation and workspace isolation.
- No removal of audit/data integrity/business workflows to optimize a synthetic score.
- Every optimization must be measurable and regression-tested.

## Initial code findings
1. AuthenticatedWorkspace currently awaits ensureWorkspaceAndSeed() then fetchReferenceData() before mounting AppShell and the route.
2. ensureWorkspaceAndSeed() performs repeated workspace reads (initial/current/final) and conditionally seeds; existing-workspace startup should be checked for redundant reads.
3. Server runQuery, runGet, and runCount call ensureWorkspace(), which performs sequential user/workspace upserts on every read. This is avoidable latency-sensitive work, but removal requires an explicit provisioning invariant and regression tests.
4. Reference bootstrap issues six collection queries in parallel; each server read currently repeats workspace upserts.
5. index.html already resolves locale early and injects font preloads; CSS uses local fonts and font-display: swap. Verify deployed timing before changing strategy.
6. Route views already use lazy imports, and dashboard chart widgets are lazy. Inspect the actual build manifest before adding more splitting.

## Progress log
- Initial source inspection: findings 1–6 confirmed as code paths requiring validation.
- Production baseline/browser acceptance: pending.
- API/database changes and tests: pending.
- Bundle/font changes and before/after evidence: pending.

## Implementation progress (2026-12-18)

- Removed per-request user/workspace upserts from the authenticated read handlers (query/get/count). SQL remains scoped by the authenticated user's UID and the resolved collection scope. Workspace provisioning remains in the write/bootstrap path.
- Reduced workspace bootstrap from three sequential workspace GETs to one initial snapshot, reusing that snapshot plus known writes to construct the result. First-run seeding and seed-version persistence remain in place.
- Updated the app to mount the authenticated shell as soon as workspace provisioning completes; reference-data loading now remains behind the active route's loading boundary. Quick Add stays unavailable until its reference data is ready.
- Added source regression guards for read-path provisioning, tenant-scoped SQL, single-snapshot workspace bootstrap, and early shell mounting.
- Automated verification for these new commits is pending. The Vercel status currently reports a build-rate-limit failure; no fresh GitHub Actions run is associated with the latest commit yet.
- Production before/after LCP traces, browser verification, and deployed font/bundle waterfall evidence remain pending. No LCP improvement is claimed until those measurements exist.

- Added in-flight Firebase token-verification coalescing so concurrent first-load collection requests share one Identity Toolkit lookup rather than stampeding the auth endpoint. The existing verified-email check and five-minute successful-token cache are unchanged.
- The authenticated shell now receives provisional, non-authoritative display defaults immediately after Firebase reports an authenticated user. It is keyed to the current UID to prevent a previous account's workspace shell from being shown during account changes; authoritative workspace data replaces the provisional values after bootstrap. Private route data remains blocked until reference data is ready.

- Font trace follow-up: the shared page title is semibold (600), while the Arabic preload previously covered only weight 400. Added the local Arabic 600 face to the locale-aware early preload set and added a regression guard tying the page-title weight to that preload. This is a targeted discovery fix; deployed waterfall confirmation is still required.

- Deferred the workspace bootstrap service imports (seed service and the larger CRM service module) until after the authenticated shell's provisional state is scheduled. This removes those modules from the statically imported App entry path; route/service chunks remain shared through Vite's normal dependency graph. Build-manifest and cold-load measurements are required to confirm the resulting chunk boundaries and savings.

- Follow-up bundle audit found that `AppShell.tsx` still statically imported `fetchNotifications` and `searchGlobalRecords` from the large CRM service module. Replaced this with type-only imports and runtime dynamic imports at the notification/search interaction points, removing this remaining static path from the authenticated shell. Search imports now re-check abort/current-request state before starting the API request.
- The Opportunities route was still rendering only a generic loading fallback until reference data completed, so its actual page title could not become the LCP text candidate early. Added the real localized Opportunities title/subtitle using the shared page-header CSS tokens while the route's reference-dependent controls/data remain behind the loading state.
- Added regression guards for the shell's type-only/dynamic CRM service dependency and for early Opportunities heading rendering.

- Consolidated the remaining explicit `ensureWorkspace()` user/workspace upserts into one PostgreSQL data-modifying CTE round trip. This applies to the specialized bootstrap/read entry points that still retain legacy self-provisioning (including board/dashboard paths), while generic get/query/count remain side-effect-free. Added a guard requiring exactly one client query in this helper.

- Added an aggregate `Server-Timing: dbapi;dur=…` response header to both the Vercel DB action function and the local Express DB route. This exposes server-side processing duration in browser DevTools/Lighthouse without logging or returning tokens, user identifiers, SQL, or CRM data, and retains `Cache-Control: no-store` for private API responses. This first instrumentation stage separates server processing from browser/network delay; finer auth/pool/query breakdown still requires server-side trace instrumentation.

- CI run #423 caught one remaining static symbol reference in the manual `refreshRefs` callback after removing the top-level CRM service import. Converted that callback to a runtime dynamic import as well. The failure was a TypeScript compile error (not a runtime test failure); fixed in the subsequent commit and awaiting the next CI result.
