---
name: nextjs-app-router
description: Build and review a route in the Aqar CRM App Router apps - the file conventions, the Server and Client Component boundary, metadata, caching and the route-level states - and keep the framework out of the authorization path.
---
# Next.js App Router

## Purpose and scope

Owns the framework in `apps/**`: which file renders which URL, what runs on the server and what runs in the browser, what crosses between them, how a route carries its metadata and its loading, error and not-found states, and what caching means for a workspace-scoped read. It does not own React as a rendering model (`react-best-practices`), where a file belongs across apps and packages (`workspace-architecture`), who the caller is (`authentication-and-sessions`), the handler behind a request (`backend-api`), accessibility (`web-design-guidelines`), or what a page may cost (`performance-and-seo`).

## When to activate

- Adding, moving or renaming a route, layout, route group or page in any of the seven app directories.
- Deciding whether a component is a Server Component or needs `'use client'`.
- A page reads a cookie, a header, the locale, or a URL parameter.
- Adding `generateMetadata`, `loading.tsx`, `error.tsx`, `not-found.tsx`, or a Suspense boundary.
- Changing `next.config.ts`, a rewrite, an image or font configuration, or the Next version.
- Reviewing a diff that fetches data, adds a provider, or moves a component across the server/client line.

## Current state, dated

Re-read the tree; this is a snapshot at `main` `afb3e37` on 2026-12-24, not a description of the framework in general.

- **Next.js 16.5.3 in all seven apps**, each with `dev`, `build`, `start` and `typecheck` scripts, and `test` in five of them. Every app has `app/layout.tsx`, `app/error.tsx`, `app/loading.tsx` and `app/not-found.tsx`, and its own `next.config.ts`.
- **One deployable application, one Vercel project** (D-009). The seven directories are ownership boundaries inside one build, not seven deployments. `vercel.json` still builds the legacy `src/`, so a route in `apps/` is not yet the production surface for its URL; the legacy route keeps serving until its parity record passes.
- **The root layout is a Server Component that reads the locale cookie** and writes `<html lang dir>` from it, and exports `metadata` with `robots: { index: false, follow: false }` in all seven apps.
- **`apps/crm-sales` keeps the authenticated product in the `(app)` route group**: `apps/crm-sales/app/(app)/layout.tsx` is a Server Component that reads the cookie and renders `AppShellHost`; the sign-in route and the four legal routes sit outside the group and bring their own chrome.
- **The client boundary is one file, not scattered.** Five apps mount their providers in `app/providers.tsx`; in `apps/crm-sales` that file carries `'use client'` and mounts the Firebase session, the API client configuration, i18n and toasts. Route pages stay server components and delegate to a feature gate.
- **Metadata is per locale**: each route exports `generateMetadata` that reads the same cookie and returns an Arabic and an English title and description, for example `apps/crm-sales/app/(app)/companies/[id]/page.tsx`.
- **Dynamic segments are promises in this version**: `apps/market-research/app/(app)/competitors/[id]/page.tsx` types `params` as `Promise<{ id: string }>` and awaits it. Check the installed version before writing the older synchronous shape.
- **`next.config.ts` is typed with `NextConfig`** and carries no production rewrite. `apps/crm-sales/next.config.ts` adds an `/api/:path*` rewrite only when `NEXT_E2E_API_ORIGIN` is set, which is unset in every build and deployment, so the browser harness can reach the Express API same-origin.

## Required investigation

1. Which app owns this URL? Read the ownership matrix and `frontend-product-flow-architect` before creating a route; a route in the wrong app is a duplication, not a new screen.
2. Is the legacy route still serving it? Read `src/App.tsx` and the route registry before you move anything: both surfaces run until parity is recorded.
3. Where does the data come from? Trace the gate or the page to `@aqar/api-client` or a server read. A route that fetches in an effect when a server read exists is a regression, not a shortcut.
4. Which layout chain wraps it? The root layout, then the group layout. A page that paints its own header or sidebar is a second shell.
5. What is the cookie doing here? Locale comes from the `locale` cookie in a server layout and in `generateMetadata`; a client-only read of it is the hydration mismatch `apps/crm-sales/app/login/page.tsx` was written to avoid.
6. Does the route need a state file? Check whether a sibling route already carries `loading.tsx`, `error.tsx` or `not-found.tsx` that this one inherits, and whether it needs its own.

## Engineering principles

- **Server by default; the boundary goes at the leaf.** A page, a layout and a data read are Server Components. `'use client'` goes on the smallest component that needs an event handler, browser state or a hook, not on the page and never on the root layout.
- **What crosses the boundary is data, not behaviour.** Props from a Server Component to a Client Component must be serialisable. A function, a class instance, a database client, a session object or a secret does not cross.
- **The shell is server-rendered and owns the chrome.** One shell, from `@aqar/ui/shell`, rendered by a group layout. A screen does not paint navigation or a footer.
- **The framework is not the authorization layer.** A layout check, a redirect and middleware are routing. The API decides, on every request (`authentication-and-sessions`, `tenant-boundaries`).
- **Caching is a decision with a name.** A workspace-scoped read is not cached by default and says so; a public read that is cached names what invalidates it.
- **Every route ships its states.** Loading, error, empty and not-found are part of the route, not a later polish, and the empty state names the next action.
- **One Next version across the apps.** A version bump is one change across seven manifests with the build of each app run, not a per-app drift.

## Implementation guidelines

### Which file renders what

| File | Renders | Notes for this tree |
|---|---|---|
| `app/layout.tsx` | The root document | Server Component; reads the `locale` cookie, sets `lang`/`dir`, exports the `robots` noindex metadata |
| `app/(app)/layout.tsx` | The authenticated shell | Server Component; renders `AppShellHost`; auth screens and legal pages stay outside the group |
| `app/**/page.tsx` | One URL | Server Component by default; delegates to a `*Gate.tsx` or a feature view |
| `app/**/loading.tsx` | The pending state | Present in all seven apps; uses the design-system `LoadingState` |
| `app/**/error.tsx` | The failure state | Must be `'use client'`; it receives `reset` |
| `app/**/not-found.tsx` | The 404 | Can be a Server Component; `apps/crm-sales/app/not-found.tsx` reads the cookie for its two languages |
| `app/**/route.ts` | An HTTP endpoint | An adapter only: validate, pass the token to the shared handler, shape the response (`backend-api`) |

### The server/client boundary, as a checklist

- Does the component need `useState`, `useEffect`, an event handler, `usePathname`, `useParams` or a browser API? Only then `'use client'`.
- Does it need data? Read it on the server, or through `@aqar/api-client` in a client leaf that already has the session (`apps/crm-sales/app/providers.tsx` configures it once per app).
- Is it a secret, a key or a server module? It cannot be imported from a client module. Only `NEXT_PUBLIC_`-prefixed variables reach the browser, and `packages/auth` receives its configuration from the host rather than reading the environment itself.
- Is a provider being added? Providers belong in `providers.tsx` beside the existing four, not in a page, so every route gets the same wiring once.

### Adding a route, in the order the work happens

1. Name the owning app and the URL, and confirm the legacy route that serves it today.
2. Create `page.tsx` as a Server Component; export `generateMetadata` with the Arabic and English pair, reading the locale the same way its siblings do.
3. Render a gate: `'use client'`, `useAuth` from `@aqar/auth`, `LoadingState` until `authReady`, `LoginScreen` when signed out, the feature view when signed in. The shape is `apps/crm-sales/app/(app)/prospects/ProspectsGate.tsx`; do not invent a second one.
4. Wire the feature to `@aqar/api-client` with the typed action from `@aqar/contracts`; do not call `fetch` against `/api/db` by hand.
5. Add the route's own `loading.tsx`, `error.tsx` or `not-found.tsx` only where the inherited ones are wrong for it.
6. Record the parity row before the legacy route is removed: same URL, same API actions, same authorization outcome, same states, same metadata in both languages.

### Cookies, params and search params

Read `cookies()` from `next/headers` in a Server Component or in `generateMetadata`, and pass the value down as a prop. A dynamic segment is awaited in this version (`const { id } = await params`). Query parameters that drive a filter stay in the URL so back, forward and a shared link keep working; `apps/crm-sales/features/opportunities/OpportunitiesView.tsx` reads and writes them through the URL rather than component state.

### Caching and revalidation

The default for a workspace read is no cache: the data is scoped to a caller and a workspace, so a cached copy is either useless or a leak. Where a route does cache, state the key, the lifetime and the invalidation in the PR, and confirm the mechanism against the installed Next version rather than the one in memory.

### `next.config.ts`

Keep it typed (`NextConfig`) and keep it empty of production rewrites, redirects and headers that belong in `vercel.json`. A rewrite that exists for the harness is gated by the harness's own environment variable, as `apps/crm-sales/next.config.ts` does, so the production build has one shape. A new rewrite is a new public path and belongs in `docs/security/non-db-api-endpoints-and-trust-boundaries.md`.

### What each change has to pass

| Change | Runs |
|---|---|
| Any route or component in an app | `pnpm --filter @aqar/<app> test`, `pnpm --filter @aqar/<app> typecheck`, `pnpm --filter @aqar/<app> build` |
| A layout, provider or locale read | `pnpm test:next-locale` (renders each app and asserts `<html lang dir>` for both cookies) |
| Anything crossing apps or packages | `pnpm check:boundaries` |
| A UI change | `pnpm audit:a11y` on the routes it covers, with the failure reason recorded |
| The Next version | All seven app builds, sequentially: parallel Next builds have exhausted the machine before |

## Anti-patterns

- `'use client'` on a page or a layout to make one button work.
- Reading the locale only in the browser, which renders a different `<html dir>` than the server sent.
- A secret, a database client or a session object passed as a prop into a client component.
- A route that fetches in `useEffect` while its data is available to a server read.
- A page that paints its own header, sidebar or footer.
- A second provider file, or a provider mounted in a page instead of `providers.tsx`.
- `generateMetadata` missing, or present in one language only, on a route that has a title today.
- A route handler that verifies the token itself or decides the workspace.
- A production rewrite added to `next.config.ts` because it was easier than `vercel.json`.
- Treating an app directory as its own deployment (D-009).
- Writing the synchronous `params` shape from an older Next version.

## Security considerations

- **The server/client line is a trust boundary.** `server-only` on server modules, no credential in a client bundle, and a key that reaches the browser is a confirmed finding (`security-review`).
- **Middleware is routing.** It can be bypassed by calling the API directly; it never replaces the verifier.
- **A redirect is not an authorization decision.** A cross-app `returnUrl` is validated against the known app hosts; a token in a query string leaks into every proxy log on the way.
- **A cached response is a shared response.** Anything cached must be identical for every caller who can read it.
- **A preview deployment is not production**: its own callback, its own credentials.

## Testing and validation

- The app's own project: `pnpm --filter @aqar/crm-sales test` and the same for the app that changed; the gate and route tests live beside them (`apps/crm-sales/app/(app)/routes.test.tsx`, `apps/crm-sales/app/layout.test.tsx`, `apps/crm-sales/app/legal.test.tsx`).
- The locale contract over HTTP: `pnpm test:next-locale`.
- The build: `pnpm --filter @aqar/<app> build`, because a route that only works in dev is not migrated.
- The journey, where one exists: `e2e/next` runs the browser harness against the app and the platform API on separate ports.
- Report which of these ran on the exact commit, and which did not run at all.

## Definition of done

- The route lives in the app that owns it, and the legacy route's parity row is written before anything is removed.
- Pages and layouts are Server Components; the client boundary is a leaf, and only serialisable data crosses it.
- The route carries its metadata in both languages and the states it needs.
- The cookie, params and search-param handling match the installed version and the sibling routes.
- No second shell, no second provider file, no framework-level authorization decision.
- The app's tests, typecheck and build ran on the exact commit; `pnpm test:next-locale` ran if a layout or locale read changed.
- What remains unverified is stated rather than implied.

## Related skills

`react-best-practices` for the React model inside these components, `workspace-architecture` for which app and package a file belongs to, `authentication-and-sessions` for the gate and the session, `backend-api` for the handler a route handler adapts, `frontend-product-flow-architect` for the journey and the route inventory, `web-design-guidelines` for the accessibility of what renders, `performance-and-seo` for what the page may cost, `testing-quality` for the command list.
