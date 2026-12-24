---
name: react-best-practices
description: Build and review React in this repository - state, effects, rendering and bundle shape in the current Vite app, and the App Router rules that govern an app only once #203 creates one.
---
# React Best Practices

## Purpose and scope

Owns React as a rendering model: component boundaries, state, effects, keys, forms, loading and error states, and what ships to the browser. The same model runs in both shapes of this repository, the legacy Vite app in `src/` and the seven App Router apps under `apps/`; the framework rules that surround it - which file renders a URL, the server/client boundary, metadata, caching - belong to `nextjs-app-router`, and this skill points there rather than restating them. It does not own type placement (`typescript-engineering`), layer placement (`application-architecture`), visual direction (`frontend-design`), or journey design (`frontend-product-flow-architect`).

## When to activate

- Writing or changing a component, hook, context or provider.
- A page feels slow, a bundle grows, or a list re-renders more than it should.
- Introducing client state, a fetch, a form, a modal or a lazy boundary.
- Working in a component under `apps/**`: a client leaf, a gate, a provider, or a feature view rendered by a server page. The framework rules around it are in `nextjs-app-router`.
- Reviewing a diff that adds `useEffect`, `useMemo`, a context, or a client component.

## Current state, and the target

The tree decides. Read it before applying a rule.

- **Current:** React 19 on Vite, a single client-rendered SPA. Routes are registered in `src/App.tsx`, the shell is `src/components/layout/AppShell.tsx`, features live in `src/features/<feature>`, data goes through `src/services/*` to the central API, and the browser bundle is what `vite build` produces under `dist/`.
- **Current guards:** `src/lib/performance.guard.test.ts` asserts that CRM service code stays out of the statically loaded shell, that the authenticated shell mounts before API and reference data complete, and that a page heading renders while reference data is pending. Those are rendering decisions with tests attached; do not undo them by accident.
- **Current tests:** component and hook tests with `@testing-library/react` beside their source, and the unit suite runs them.
- **Both shapes are real, dated 2026-12-24 at main `afb3e37`.** The legacy app is React 19 on Vite and still serves the product; the seven app directories under `apps/` are Next.js 16.5.3 and render their own routes. So the React rules below apply to components in either tree, and the question is not whether an App Router app exists but which component you are holding.
- **The framework around an app component is `nextjs-app-router`.** Route files, the server/client boundary, `generateMetadata`, `loading.tsx` and `error.tsx`, caching and `params` are that skill's rules. Read it before changing a page or a layout in `apps/`.

## Required investigation

1. Which tree am I in? `src/**` is the Vite app that is deployed today; `apps/**` is an App Router app. A pattern from one is wrong in the other, and `nextjs-app-router` owns the second.
2. What already renders this data? Trace the component to its service call before adding a fetch, a context or a cache.
3. Which guard covers this area? Read `src/lib/performance.guard.test.ts` before changing the shell, the bootstrap or a provider call.
4. What ships to the browser? `vite build` output today, `next build` output later. A dependency moved is only off the client if the build says so.
5. Does the state belong to the server? If the value comes from the API, the client is caching it, not owning it.

## Engineering principles

- **Derive, do not duplicate.** Computed values come from props and state; a second copy of a derived value drifts.
- **Effects synchronise with the outside world.** A fetch, a subscription, a DOM measurement. Data flow between components is props or a server read, not an effect chain.
- **State has one owner and the narrowest scope.** Lift only when two siblings genuinely share it; prefer composition to a global.
- **The shell renders first.** A page heading, a skeleton or a shell that paints before reference data is a feature, and the guard suite says so.
- **Keys are identity.** An index key on a reorderable list is a bug with a delay.
- **Measure before memoising.** `useMemo` and `memo` are costs with a benefit you have not proved until you measure.

## Implementation guidelines

**Components.** Small, named by what they render, one job. Semantic HTML first; a `div` with a click handler is a keyboard and screen-reader defect. Controlled inputs with an explicit empty and error state. Every list has stable keys and an empty state that names the next action.

**State and effects.** Local state in the component; shared state lifted to the nearest common owner; a context only for something genuinely ambient (theme, locale, session) and never as a data cache. An effect that fetches has a cancellation path and a loading and error branch. Prefer `useTransition` for a state update that can wait, and `useDeferredValue` for a list that re-renders on every keystroke.

**Loading and failure.** Every asynchronous region has three visible states: pending, failed with a reason and a retry, and empty with a next action. A spinner that can hang forever is not a state.

**Bundle budget.** What ships is a number, not an opinion. `performance-and-seo` owns the page-level budgets and the Core Web Vitals; these three are the part a component, a dependency or a lazy boundary controls. Starting values, to be replaced by the measured baseline the first time anyone runs the command:

| What | Budget (gzip) | Why that number |
|---|---|---|
| The statically loaded shell | 250 KB | It is on every screen before any data arrives, and the guard suite already keeps CRM service code out of it |
| Any single route or feature chunk | 180 KB | A chunk that size is usually a dependency that should be dynamic or server-side |
| Everything one screen loads | 400 KB | Past this, a phone on a mobile network starts to feel it |

`pnpm build` prints a gzip column per asset. When you need the total rather than one line, read the output directory:

```bash
node -e '
const fs = require("fs"), zlib = require("zlib"), path = require("path");
const dir = "dist/assets";
const rows = fs.readdirSync(dir).filter((f) => f.endsWith(".js"))
  .map((f) => ({ f, gzip: zlib.gzipSync(fs.readFileSync(path.join(dir, f)), { level: 9 }).length }))
  .sort((a, b) => b.gzip - a.gzip);
for (const r of rows) console.log((r.gzip / 1024).toFixed(1).padStart(8) + " KB  " + r.f);
console.log("total", (rows.reduce((s, r) => s + r.gzip, 0) / 1024).toFixed(1), "KB");
'
```

A change that crosses a budget states the before and after from that command in the PR body. Nothing enforces these numbers in CI yet: the gate that exists is structural (`src/lib/performance.guard.test.ts`), and a budget with no measurement behind it is a wish.

**The re-render check.** A render count in the test is the cheapest proof that a component renders once per change rather than once per item:

```tsx
it('re-renders the list once per keystroke, not once per row', () => {
  let renders = 0;
  function Probe() { renders += 1; return <SearchBox />; }
  render(<Probe />);
  const before = renders;
  act(() => { fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'شركة' } }); });
  expect(renders - before).toBeLessThanOrEqual(2);
});
```

Assert a bound rather than an exact count: React may render twice for a transition, and an exact number turns an optimisation into a broken test. If the count is higher than the bound, reach for `useDeferredValue` on the list or `useTransition` on the update before reaching for `memo` everywhere.

**Inside an app, the component is the unit this skill governs.** A page or layout is a server component (`nextjs-app-router`); the component this skill reviews is the client leaf underneath it - the gate, the view, the form, the list. State, effects, keys and the re-render bound are the same rules as in `src/`, and the same test shape applies: `apps/crm-sales/app/(app)/routes.test.tsx` and the feature tests beside their source are where a component's behaviour is pinned.

**Testing each of those.** A client component is unit-tested beside its source, in the app's own project. A server component or a server action is covered through the route with a contract test or E2E, because shallow-rendering it proves nothing about production.

## Anti-patterns

- `useEffect` used to move data between components.
- A context that has become an application-wide data cache.
- Index keys on a list that can reorder.
- A client component wrapping a whole page in an App Router app, which defeats the boundary.
- A secret or a server-only module imported into a client module.
- A spinner with no failure branch.
- Memoising everything as a performance strategy.
- Re-adding CRM service code to the static shell that the guard suite deliberately keeps out.
- Describing an App Router behaviour as if the Vite app already had it, or a Vite pattern as if an app had it.

## Security considerations

- The client is not a trust boundary. Hiding a control is UX; the handler decides (`tenant-boundaries`).
- In an App Router app the server/client boundary is a security boundary: `server-only` on server modules, secrets in non-public variables, and a credential in the client bundle is a confirmed finding.
- `dangerouslySetInnerHTML` only with content the server sanitised, never with a provider or model payload.
- A hydration mismatch can render one value on the server and another in the browser; for anything that drives a decision, render it once.

## Testing and validation

- `pnpm test` for the component and hook tests, plus `src/lib/performance.guard.test.ts` when the shell, bootstrap or provider calls change.
- `pnpm typecheck` for the client program; `pnpm build` when the change affects what ships.
- `pnpm audit:a11y` for the browser-level pass on the routes it covers, with the visible failure reason recorded.
- For an App Router change: the route's contract or E2E test, and the build output for what reached the client.
- Report which ran on the exact commit and which did not.

## Definition of done

- State has one owner and the narrowest scope; no effect is carrying data flow.
- Loading, error and empty states exist for every asynchronous region, and the heading renders before reference data.
- Keys are stable, the markup is semantic, and the guard suite still passes.
- Nothing server-only reached the client bundle, and the build output confirms it.
- In an App Router app, the client boundary is at the leaves and the data read is on the server.
- Unverified behaviour is stated rather than implied.

## Related skills

`nextjs-app-router` for the route files, the server/client boundary and the states around a component, `typescript-engineering` for component typing and prop shapes, `application-architecture` for where logic lives, `frontend-design` and `web-design-guidelines` for the visual and accessibility review, `performance-and-seo` for what is measured, `testing-quality` for the command list.
