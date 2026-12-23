# Next.js and Seven-App Migration Roadmap

**Issue:** [#201](https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/issues/201)

**Inventory baseline:** `main` at `2c77acb`, 2026-12-20 (reconciled with D-009 and `main` at `ef514c3` on 2026-12-23)

**Status:** Architecture sequence and gates only. No application code or build configuration is moved by this document.

> [!IMPORTANT]
> **D-009 Authoritative Topology (reconciled 2026-12-23):** Older text in this roadmap described seven independently deployable apps. **D-009** supersedes that: there is **one deployable Next.js App Router application** and **one Vercel project**. The seven `apps/` directories are business/domain ownership boundaries using shared `packages/` and the same central backend (`api/_lib/*`) and PostgreSQL database.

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
- Use the seven `apps/` directories as business/domain ownership boundaries inside **one deployable Next.js App Router application** on **one Vercel project** (per **D-009** and `AGENTS.md`). Each app directory owns its routes and business features and consumes shared Platform workspace packages through explicit public exports. An app must not import another app's private source. The other app directories do not become separate Vercel projects.
- Shared Platform owns identity, API client/contracts, design system, locale/direction, shell, provider adapters, and operational plumbing as packages/capabilities. It is not an eighth business app.
- Move existing route behavior; do not use this migration to fill empty Solution Studio or Delivery & Success with invented features or to create new tables.
- Keep all existing URLs as the first-cutover paths. Next route groups in parentheses can group code without adding URL segments. Alternate app-prefixed URLs require an explicit alias/redirect table and compatibility tests before adoption.

## Phases and gates

| Phase | Work owned by a future approved implementation task | Exit gate / evidence | Dependency |
|---|---|---|---|
| 0. Inventory and architecture | Route, feature, owner, domain dependency, current API/provider, and acceptance inventory (Issue #201) | Every implemented business route/feature has one destination; platform-only surfaces are named; open gaps are separate; no source code moves. Inventory PR #209 is merged. | Complete |
| 1. Package manager and repository tooling | Pin pnpm and migrate package scripts, CI, automation, docs, audit and deployment configuration (Issue #202; PR #208) | Frozen-lockfile install and applicable CI pass on the exact head; Vercel preview install is separately verified and recorded before deployment cutover. The implementation is merged; the Vercel preview evidence remains open in #202. | Phase 0 |
| 2. Next.js foundation and shared packages | Establish the seven Next.js apps and shared packages, verified auth/tenant context, API contracts, locale/direction, design-system bridge and parity harness (Issue #203; PR #210) | Independent app production builds, auth and tenant tests, HTTP-rendered Arabic RTL/English LTR checks, package-boundary checks, and legacy Vite build pass on the exact reviewed head. | Phase 1 |
| 3. Venture Studio and Market Research | Migrate Ideas and competitor journeys in two bounded route-group PRs (Issue #222) | Every route and nested state in the acceptance matrix passes with existing API/data ownership, direct links, permissions, responsive accessibility, RTL/LTR and Vite rollback evidence. | Phase 2 |
| 4. Solution Studio and Commercial Hub | Migrate the existing Commercial Hub surfaces. Keep Solution Studio empty unless a separate approved task establishes an actual feature and domain contract. Run a domain ownership gate before proposing any new schema. | Commercial Hub route parity passes; any Solution Studio capability and schema has its own approved owner, lifecycle, authorization, migration and acceptance decision. | Phase 3 |
| 5. CRM & Sales | Migrate dashboard, prospects, companies/details, contacts, opportunities, activities and follow-ups in bounded slices. | Each route and workflow has parity evidence and preserves shared record contracts without cross-domain direct writes. | Phase 4 |
| 6. Delivery & Success | Establish whether a current or approved business capability belongs here before implementation. | No existing feature is reassigned and no placeholder product is invented; any approved capability has an explicit domain/access contract and its own acceptance evidence. | Domain decision |
| 7. Growth & Operations | Migrate imports, campaigns, assistant, jobs, social/chatbot/templates, channels, matching, reports, settings and public legal/data-deletion surfaces. | Route, background, provider, permission, locale and operational parity pass, including callback and webhook behavior. | Phase 6 and verified provider dependencies |
| 8. Single-project cutover and release | Prove single-project Vercel Root Directory / install / build configuration, API handler availability, environment safety, monitoring, rollback and production readiness. Retire Vite only in a separately reviewed change. | Every route, public endpoint, background flow and external callback passes the exact release-candidate matrix; rollback and owner approval are recorded. | Phases 1–7 |
| 9. Repository guidance | Update materially affected English/Arabic project-local skills, AGENTS.md, skills catalog, generated index and skill-improvements log. | Guidance matches the shipped architecture and documented recurring failures; generated files and indexes are consistent. | Relevant phase changes |

## P3–P8 route order and ownership guardrails

1. **P3 — Venture Studio and Market Research:** Ideas and competitor intelligence. Keep existing Company, Sector, EvidenceSource, Need/Pain, Finding and Opportunity relationships explicit.
2. **P4 — Solution Studio and Commercial Hub:** migrate existing Commercial Hub routes. Solution Studio stays an empty boundary until separately approved capability work establishes ownership, lifecycle, API/data and acceptance needs. Do not create proposal persistence unless separately approved.
3. **P5 — CRM & Sales:** dashboard, prospects, companies/details, contacts, opportunities, activities and follow-ups. Preserve shared record ownership and contracts.
4. **P6 — Delivery & Success:** proceed only after proving the domain gap and approving ownership/access. No current route is moved there as a placeholder.
5. **P7 — Growth & Operations:** imports, campaigns, assistant, jobs, social/chatbot/templates, channels, matching, reports, settings and public legal/data-deletion surfaces. Preserve the existing Arabic-only legal content; separately approve any legal translation. Sequence provider-dependent flows after auth, deployed callbacks and webhook adapter behavior are verified.
6. **P8 — Cutover:** prove the single-project Next.js Vercel deployment topology, API handler availability, and rollback before changing route ownership or retiring the Vite application.

This sequence follows Epic #200. Each route group remains an independently verifiable slice with its own issue-linked PR and exact-head evidence. Global search, notifications, Quick Add, assistant widget and shared navigation keep one explicit Platform integration contract.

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
- **P6 decision (recorded):** the domain ownership matrix finds no current Delivery & Success route, delivery workspace, support-case feature or customer-success aggregate. No existing feature is reassigned and the `apps/delivery-success` boundary stays empty; any future capability there needs its own approved domain, access and acceptance contract before implementation.

## Current blockers and next decisions

- **D-009 topology is authoritative:** one deployable Next.js App Router application and one Vercel project, with seven `apps/` directories as domain ownership boundaries (superseding earlier "seven independently deployable apps" phrasing).
- **Merged vs. accepted status (as of `main` at `ef514c3`):** P0 (`#201`), P1 (`#202` implementation), P2 (`#210`), P3, P4, P5, and P7 (`#322`) have code merged on `main`, while their GitHub issues remain open until full acceptance evidence is verified. PR `#314` (`feat/p7-1-core-and-read-journeys`) is the only open PR under active review and remediation.
- P1 implementation PR `#208` is merged. Keep `#202` open until a Vercel project owner verifies and records preview install behavior, as required by the PR's remaining deployment evidence.
- Verify the SSR/session approach while preserving Firebase verification and server-derived workspace identity before moving authenticated routes.
- Verify the existing Telegram callback path in both runtimes (`vercel.json` rewrite to `api/webhooks/meta.ts`, and the Express route), plus deployed callback registration and operational endpoint exposure.
- Complete Next.js runtime E2E coverage across all seven app directories (`e2e/next/lib/config.mjs` currently covers `market-research` and `venture-studio`) and prove single-project Vercel Root Directory cutover & rollback.
- Define the access boundary for any future client-specific research.
- Keep Solution Studio and Delivery & Success empty until separate approved work establishes their domain and acceptance contracts.

## Documentation drift found outside this migration-owned set

The source baseline has Ideas and the workflow runtime on `main`, but several domain/roadmap documents still describe them as unmerged or absent. They were not edited here because their canonical ownership sits outside the migration inventory; their maintainers should reconcile them against source before relying on their status:

- `docs/domain/canonical-entity-registry.md` and `docs/domain/context-map.md` describe workflow implementation as a draft PR.
- `docs/domain/workflow-engine.md` says the runtime is unavailable on `main` and references the draft branch.
- `docs/domain/requirements-traceability.md` says PR #190 is not merged and its completion remains pending.
- `docs/domain/idea-aggregate.md`/Idea requirements and `docs/roadmap/implementation-backlog.md` should be checked against the implemented `crm.ideas` migration and `/ideas` route.
- `docs/architecture/workflow-engine-phase-2-implementation.md` still identifies PR #190 as a draft; it is an architecture contract owned by that phase, not edited in this inventory.

The route-count/Idea drift within the frontend journey, navigation and screen documents was reconciled in those existing documents. Remaining domain/roadmap drift is reported rather than silently rewritten in a separate owner's document.

The complete implementation evidence is governed by the [Migration Acceptance Matrix](acceptance-matrix.md); inventory completion does not mean migration completion.
