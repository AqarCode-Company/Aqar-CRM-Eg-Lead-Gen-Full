---
name: application-architecture
description: Decide where logic lives inside an application - the dependency rule, business rules versus adapters, and the exit criteria a module must meet before it earns its own app.
---
# Application Architecture

## Purpose and scope

Owns layering inside an application: which layer may import which, where a business rule lives, what an adapter is allowed to decide, and when a piece of the product has earned extraction into its own app. It does not own package placement between apps (`workspace-architecture`), the meaning of a domain concept (`domain-modeling`), or the schema (`neon-postgres`).

## When to activate

- Adding a feature that crosses UI, API and database.
- A route handler, a component or a service is growing past its job.
- Deciding whether a piece of the product should become one of the seven apps.
- Reviewing a diff that puts SQL, a permission decision or a business rule somewhere new.
- Something needs to be shared between the browser and the server.

## Current state

Read the tree; this is a snapshot, not a description of what exists.

- One Vite SPA under `src/`, one Express entry `server.ts`, one Vercel adapter `api/db/[action].ts`, and shared handlers under `api/_lib/`. `apps/` and `packages/` exist now: seven Next.js apps under `apps/` and eleven shared packages under `packages/`, with `packages/ui`, `packages/design-tokens`, `packages/i18n`, `packages/contracts` and `packages/tenant-context` among them. The legacy SPA still serves the authenticated product, so both shapes are live and the rules below apply to each in its own tree.
- The layers that already exist, from outside in: the browser (`src/features/*`, `src/services/*`), the transport adapters (`server.ts` mounts and `api/**`), the shared handlers (`api/_lib/*.ts`), and the data layer (`api/_lib/db.ts` over the `crm` schema).
- The adapter is already thin by design: `server.ts` mounts a route, `api/db/[action].ts` receives it, `api/_lib/apiHandlers.ts` dispatches, `api/_lib/db.ts` authorizes and executes. The rule that keeps it thin is already written in `backend-api`: an adapter may not make a second authorization decision.
- There is no service layer between handlers and SQL, and there is no repository abstraction over `db.ts`. That is a deliberate shape, not a gap: the constrained generic path is the abstraction.

## Required investigation

1. Trace one request end to end for the area you are touching: component → service → adapter → handler → SQL. Name each file.
2. Find where authorization is decided. If your change adds a second place that decides it, stop.
3. Find where the business rule already lives. A rule that exists in a handler and is about to be reimplemented in a component is a duplication, not a feature.
4. Check whether the change introduces a second writer for an aggregate, or a second source of truth for a derived value.
5. Check what the client already knows. A rule enforced in the browser for UX is not the rule; the server still decides.

## Engineering principles

- **The dependency rule.** An inner layer does not know about an outer one. `api/_lib` does not import from `src/`; a handler does not know which adapter called it; a component does not import server code.
- **Adapters translate; they do not decide.** An adapter parses the transport, forwards the token, and shapes the response. It does not authorize, scope a query, or apply a business rule.
- **One place decides authorization.** Today that is `authenticateRequest` plus the tenant predicates in `api/_lib/db.ts`. A second decision point is a defect even when it agrees.
- **Business rules live where they can be enforced.** If a rule must hold for every caller, it belongs in the handler or the database, not in a component and not in a shared utility that both sides call for convenience.
- **The database is not a service layer.** A view, a trigger or a function that encodes product policy hides the rule from the code that reviews it.
- **Explicit contracts over shared internals.** Two modules talk through a typed function or a published contract, not by reaching into each other's files.

## Implementation guidelines

| Kind of code | Where it goes |
|---|---|
| Transport parsing, status shaping, token forwarding | The adapter (`api/**`, `server.ts` mounts) |
| Authorization, validation, business rules, SQL | `api/_lib` handlers |
| UI state, presentation, form validation for UX | `src/features/<feature>` |
| A rule both sides need to agree on | The server owns it; the client mirrors it for UX and never as the check |
| A type crossing the boundary | `typescript-engineering` decides the placement |

**Adding an action.** A new capability on the generic path is an entry in the allow-list plus a handler, not a new Express mount. A new mount is a new public entry point and needs the threat model in `security-review` updated.

**Keeping the adapter thin.** If you find yourself writing a predicate in the adapter, ask which handler owns it. If none does, the handler is missing the rule and the fix is there.

**Sharing between browser and server.** Share the type and the validation schema, not the enforcement. The browser may pre-validate for speed; the handler validates again because the browser is not a trust boundary.

**Stateful outbound work.** Claim the row atomically before provider I/O, and treat a timeout as an ambiguous outcome rather than a failure. The pattern is in `backend-api`; do not invent a second one.

### The boundary check, and the assertion it cannot make

Two checks, covering two different edges.

**The workspace edge is scripted.** `pnpm run check:boundaries` (`scripts/check-package-boundaries.mjs`) scans `apps/` and `packages/` and fails on an app importing another app, a package importing an app, an import of a package the importer does not declare in its own `package.json`, an import into another package's internals instead of its declared exports, and a relative import that escapes into another workspace package. It does not scan the legacy root application, which is not in the workspace graph yet - so a green run says nothing about `src/`.

**The layer edge is an assertion you run.** No script covers `src/` against `api/`, so the check is a grep with a known answer:

```bash
grep -rn "from '\.\./\.\./src\|from '@/" api/ server.ts
```

A pass is a short list, not an empty one: today the only hits are `api/_lib/websiteAddons.ts` and its integration test importing `src/types/websitePricing`, a types module with one helper and no server behaviour. Any other hit is a finding, and a hit that reaches a component, a hook or a service module is a defect whatever else it does. Run it before and after a change that moves code across that edge, and quote the output rather than saying the direction is intact.

## The modular-monolith exit criteria

A piece of the product earns its own app only when **all** of these hold. If one fails, it stays a module, and the reason is recorded.

1. **Its own journey.** It has a route namespace, a navigation entry and a user goal that does not require another app's screen to make sense.
2. **Settled ownership.** One writer per aggregate, named, with the owner documented in the domain ownership matrix.
3. **Expressible authorization.** Its access rules fit the existing model - workspace identity from the verified token plus record-level checks. Needing a new RBAC model blocks extraction, it does not justify one.
4. **A real ownership boundary, not a deployment boundary.** It can be built and tested as an ownership slice with shared packages and the central API, without importing another app's source or depending on another ownership directory being deployed. All seven app directories ship through the one deployable application and one Vercel project; this criterion never authorizes a separate Vercel project.
5. **A parity record.** Every route it takes has a written parity record: nested states, API actions, authorization outcome, error and empty states, accessibility, locale and metadata. Until that exists, both surfaces run and the old one keeps working.
6. **No new table before the domain gate.** Extraction is not a reason to add schema; the ownership, lifecycle, authorization and migration review comes first.
7. **Contracts, not tables.** Its cross-boundary reads go through published contracts and its writes go through the owning domain's command.

Extraction is not the fix for a code-organization problem. A module that is hard to navigate is a module to restructure, and moving it into a seventh app directory buys no deployment boundary and no independent release (D-009) - it only moves the mess.

## Anti-patterns

- SQL or a tenant predicate in a component, a service or an adapter.
- A route handler that re-derives the workspace from a body field.
- A shared `utils` module that quietly holds business rules used by both sides.
- A permission check in the UI presented as the enforcement.
- Two handlers writing the same aggregate in different ways.
- A repository abstraction added over `db.ts` "for testability" while the tests keep hitting the database.
- Extracting an app to escape a large file.
- A second authorization decision that agrees with the first today.

## Security considerations

- The adapter is the attack surface, the handler is the decision point. Confusing the two is how a route ships without tenant scoping.
- Every entry point is public until proven otherwise; the threat-model section of `security-review` enumerates them from `server.ts` and `vercel.json`.
- Client-side checks are UX. Removing one may break a flow; keeping only one is a vulnerability.
- A new module boundary that carries data across it needs the same authorization the original path had, and a negative test proving the new path refuses a foreign workspace.

## Testing and validation

- A handler change gets a handler test with a foreign-workspace negative case, in the existing suites under `api/_lib`.
- A new adapter path gets a contract test: unauthenticated, wrong method, unknown action, and one real read - the shape `scripts/verify-api-contract.mjs` already probes.
- A moved rule keeps its old test; a deleted test is a lost guarantee.
- Run `pnpm test`, `pnpm typecheck` and `pnpm typecheck:server` on the exact commit, and say what was not run.

## Definition of done

- The layer that owns each changed rule is named, and the change did not add a second decision point.
- No SQL, tenant predicate or permission decision sits outside `api/_lib`.
- The dependency direction is intact: no inner-to-outer import, no cross-feature internal import.
- If extraction is proposed, all seven exit criteria are addressed in writing, and any that fail are named as reasons to wait.
- Tests cover the boundary the change crosses, and unverified areas are stated.

## Related skills

`workspace-architecture` for where code lives across apps and packages, `domain-modeling` for what an aggregate is, `backend-api` for the handler contract, `security-review` for the entry-point model, `decision-records` when the extraction is approved.
