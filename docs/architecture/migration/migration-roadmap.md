# Next.js and Seven-App Migration Roadmap

**Issue:** [#201](https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/issues/201)

**Inventory baseline:** `main` at `2c77acb`, 2026-12-20

**Status:** Architecture sequence and gates only. No application code or build configuration is moved by this document.

## Existing-document crosswalk

To avoid duplicate route and ownership catalogs, these existing documents are the equivalent deliverables:

| Requested deliverable | Canonical repository document |
|---|---|
| Feature and route inventory | [Frontend-to-Backend Dependency Map and Migration Feature Inventory](../frontend-to-backend-dependency-map.md) |
| Seven-app ownership | [Domain and Business-Application Ownership Matrix](../domain-ownership-matrix.md) |
| Cross-app/backend dependencies | [Migration Domain Dependencies and Contracts](domain-dependencies.md) |
| Migration sequence | This document |
| Route/feature migration acceptance | [Migration Acceptance Matrix](acceptance-matrix.md) |

## Target architecture boundary

- Keep one server-side modular-monolith backend in `api/_lib/*` behind existing Express and Vercel adapters until a separate architecture decision authorizes a change.
- Organize the seven business applications as explicit feature/route ownership groups. The initial deployment count is unresolved; the recommended low-blast-radius first shape is one Next.js App Router application with route groups, not seven frontend deployments.
- Shared Platform owns identity, API client/contracts, design system, locale/direction, shell, provider adapters, and operational plumbing as packages/capabilities. It is not an eighth business app.
- Move existing route behavior; do not use this migration to fill empty Solution Studio or Delivery & Success with invented features or to create new tables.
- Keep all existing URLs as the first-cutover paths. Next route groups in parentheses can group code without adding URL segments. Alternate app-prefixed URLs require an explicit alias/redirect table and compatibility tests before adoption.

## Phases and gates

| Phase | Work owned by a future approved implementation task | Exit gate / evidence | Dependency |
|---|---|---|---|
| 0. Inventory and architecture | Route, feature, owner, domain dependency, current API/provider, and acceptance inventory (Issue #201) | Every implemented business route/feature has one destination; platform-only surfaces are named; open gaps are separate; no source code moves | Current task |
| 1. Resolve target decisions | Decide one deployment vs separate frontends, app route-group boundaries, public route placement, auth/session model for SSR, API contract/version policy, and deployed callback plus Express/Vercel adapter behavior for Telegram/ops endpoints | Approved ADR/design record and route compatibility registry; no unresolved decision is silently implemented | Phase 0 |
| 2. Platform foundation | Establish the Next App Router shell, authenticated/public layout split, verified session handoff, locale and RTL/LTR, design-system bridge, API client, error/loading boundaries, and route parity harness | Login/bootstrap, API identity, public routes, browser history, locale, and tenant-boundary tests pass with existing backend untouched | Phase 1 |
| 3. First vertical slice | Move one CRM & Sales route group and shared records/actions end-to-end while the current Vite route remains available for comparison | Route-specific acceptance row passes; deep links, auth, loading/error states, RTL/LTR, E2E data write/read and rollback path are recorded | Phase 2 |
| 4. Migrate owned business surfaces | Move the existing CRM & Sales, Venture Studio, Market Research, Commercial Hub, and Growth & Operations route groups in bounded vertical slices. Preserve exact domain APIs and integrations. | Each route group passes parity and has an evidence-linked completion record before the next group or route changes | Phase 3, app-specific dependencies |
| 5. Unimplemented destination handling | Keep Solution Studio and Delivery & Success as explicit empty boundaries until separately approved feature work establishes ownership, lifecycle, API/data and acceptance needs | No old feature is reassigned to these apps as a placeholder; any new capability gets its own approved issue | Domain decision; independent of route migration |
| 6. Cutover and retirement | Switch entry/deployment only after every route, public endpoint, background flow, external callback and operational runbook has parity. Retire Vite only in a separately reviewed change. | Full acceptance matrix passes on the exact release candidate; links/redirects, rollback and data/API compatibility are proven; owner approves cutover | All migrated groups; release approval |

## Migration order inside Phase 4

1. **CRM & Sales:** dashboard, prospects, companies/details, contacts, opportunities, activities/follow-ups. This establishes the most reused record contexts.
2. **Venture Studio and Market Research:** Ideas and competitor intelligence. Keep their existing Company, Sector, EvidenceSource, Need/Pain, Finding, and Opportunity relationships explicit.
3. **Commercial Hub:** website kit, quote calculation, public pricing, admin pricing/add-ons and history. Do not create proposal persistence unless separately approved.
4. **Growth & Operations:** imports, campaigns, assistant, jobs, social/chatbot/templates, channels, matching, reports, settings, and public legal/data deletion surfaces. Preserve the existing Arabic-only legal content; separately approve any legal translation. Sequence provider-dependent flows after auth, deployed callbacks and webhook adapter behavior are verified.
5. **Global surfaces:** shell search/notifications, Quick Add, assistant widget and shared navigation are migrated as Platform integrations while retaining their single ownership contract.

This ordering is a dependency recommendation, not permission to move several domains in one change. Route groups should be migrated one independently verifiable vertical slice at a time.

## Compatibility and rollback rules

- During migration, the existing React/Vite implementation and Next implementation may coexist, but each URL must have one declared serving owner at a time. Avoid split-brain writes from two implementations with different DTOs.
- Preserve `/`, all current route paths, nested IDs, public legal paths, query/hash behavior, browser back/forward, and current auth fallback until a reviewed compatibility decision changes them.
- Keep the same backend contract as the default. If a DTO must change, introduce a versioned adapter and update all callers before removing the previous contract.
- Do not dual-write to new persistence. The migration is a presentation/runtime move; existing PostgreSQL remains canonical.
- Rollback should route traffic back to the previous frontend without losing writes or relying on destructive database rollback. Test the exact cutover/rollback path before retiring Vite.
- Do not remove legacy components, routes, services, actions, callbacks, or API adapters based only on lack of in-repository imports. Check direct links, OAuth/provider registrations, cron, webhook callers, E2E and operator use.

## Out of scope for this architecture inventory

- pnpm install, package manager/lockfile, workspace configuration, CI/CD implementation, or deployment changes.
- Component or backend code movement, API rewrites, schema migrations, provider changes, and feature redesign.
- Creating Solution Studio or Delivery & Success business functionality.
- Deleting or renaming routes/actions based on proposed ownership alone.

## Current blockers and next decisions

- Confirm whether the seven apps are code/route groups in one Next deployment or separate deployables.
- Approve the SSR/session approach while preserving Firebase verification and server-derived workspace identity.
- Verify the existing Telegram callback path in both runtimes (`vercel.json` rewrite to `api/webhooks/meta.ts`, and the Express route), plus deployed callback registration and operational endpoint exposure.
- Define the access boundary for any future client-specific research.
- Define Solution Studio and Delivery & Success before those destinations can receive implementation work.

## Documentation drift found outside this migration-owned set

The source baseline has Ideas and the workflow runtime on `main`, but several domain/roadmap documents still describe them as unmerged or absent. They were not edited here because their canonical ownership sits outside the migration inventory; their maintainers should reconcile them against source before relying on their status:

- `docs/domain/canonical-entity-registry.md` and `docs/domain/context-map.md` describe workflow implementation as a draft PR.
- `docs/domain/workflow-engine.md` says the runtime is unavailable on `main` and references the draft branch.
- `docs/domain/requirements-traceability.md` says PR #190 is not merged and its completion remains pending.
- `docs/domain/idea-aggregate.md`/Idea requirements and `docs/roadmap/implementation-backlog.md` should be checked against the implemented `crm.ideas` migration and `/ideas` route.
- `docs/architecture/workflow-engine-phase-2-implementation.md` still identifies PR #190 as a draft; it is an architecture contract owned by that phase, not edited in this inventory.

The route-count/Idea drift within the frontend journey, navigation and screen documents was reconciled in those existing documents. Remaining domain/roadmap drift is reported rather than silently rewritten in a separate owner's document.

The complete implementation evidence is governed by the [Migration Acceptance Matrix](acceptance-matrix.md); inventory completion does not mean migration completion.
