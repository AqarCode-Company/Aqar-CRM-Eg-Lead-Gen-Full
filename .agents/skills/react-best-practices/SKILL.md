---
name: react-best-practices
description: Implement or review React components, client state, rendering and bundle performance, in the current Vite application and, after #203, in the Next.js App Router apps.
---
# React Best Practices
Apply React 19 guidance, and read the framework before applying a pattern: the tree is a client-rendered Vite app today, and #203 replaces it with Next.js App Router apps. Do not import Next.js or server-component patterns into `src/`, and do not carry Vite-only assumptions into an App Router app once one exists. `workspace-architecture` holds the stack contract. Keep state minimal and derive computed values. Use effects for external synchronization, not ordinary data flow. Reuse design-system components, stable keys, controlled inputs, semantic HTML, and explicit loading/errors. Parallelize independent requests; lazy-load genuinely heavy features. Measure before memoizing or micro-optimizing. Check RTL/LTR, keyboard use and narrow layouts.

## Next.js App Router (target, after #203)

These rules apply to `apps/**` once an App Router app exists. They do not apply to `src/**` today.

- **Server by default, client at the leaves.** A component is a server component until it needs state, effects, event handlers or a browser API. Put `'use client'` on the smallest interactive leaf, not on a page, so the boundary does not drag a subtree into the client bundle.
- **The boundary is a security boundary.** Server-only modules import `server-only`; secrets live in variables without the public prefix and never reach a client module. A credential, service key or database URL that ships in a client bundle is a defect, not a build warning.
- **Fetch on the server.** Read data in a server component or a server function rather than in `useEffect`, and make caching explicit (`cache`, `revalidate`, `no-store`) instead of inheriting a default you did not choose. Avoid client-side waterfalls across nested routes.
- **Mutations stay server-authorized.** Server actions and route handlers validate input and pass the Firebase ID token to the shared handler in `api/_lib`, whose single server-side verifier decides identity and workspace. A server action never decodes the token or derives the workspace itself.
- **States are files.** `loading.tsx`, `error.tsx` (a client component), `not-found.tsx`, and Suspense boundaries around the section that actually streams. One page-level spinner for six independent panels is a regression, not a design.
- **Read the installed version's rules.** `params` and `searchParams` are promises in recent Next versions, and `useSearchParams` needs a Suspense boundary under static rendering. Confirm against the version in the lockfile and its own documentation instead of assuming the shape you remember.
- **Measure the bundle, not the intent.** `next build` output is the evidence for what ships to the client. A heavy dependency moved into a server component is only off the client if the build says so.
- **Testing follows the boundary.** Client components are unit-tested as today; server components are covered through the route with a contract or E2E test, because shallow-rendering them tests a shape that never runs in production.

## Type placement and UI contracts
- Keep component-specific props colocated with the component, in a same-folder type module or beside it when small. Do not put UI-only props in src/types.
- Separate form state, validation state, API payloads/DTOs, and domain entities when their fields or lifecycles differ; map explicitly at the UI/API boundary.
- Keep feature-local types in their owning feature. Share types only after verifying use across independent features. Inspect imports, exports, ownership, and cycles before moving types.
- Derive repeated literal unions from one canonical as const object; prefer this over new TypeScript enums when runtime values are needed.
- Keep each feature index.ts as its narrow supported public API; do not create a giant cross-feature barrel. Keep utilities outside type modules, and remove temporary compatibility re-exports after consumers migrate.
- Preserve the project's RTL/LTR, localization, responsive, and performance patterns; follow existing conventions.
