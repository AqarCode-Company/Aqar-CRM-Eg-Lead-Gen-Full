# Execution backlog

**What this is.** The remaining work of `docs/architecture/general-plan.md`, one row per criterion that is not finished, ordered so the top of the list buys the most progress for the least risk. It is a map, not the work: no code changes here.

**Where the numbers come from.** A measurement of the plan against `main` at `ec4b707` (2026-12-24 10:22 +0200): 173 criteria across phases 0 to 9, of which 93 are met, 29 partly met and 51 not met. The method is in section 2, and it is the only place a percentage may be recomputed from.

**Since that commit.** `main` moved twice: `063f939a` (#374, the demo-workspace guard) and `7aa15770` (#371). #371 was stacked on the delivery branch, and its squash carried that work into `main` with it, so `main` now holds the delivery chain that #365 was opened to add: `db/migrations/0041_delivery_projects.sql`, `api/_lib/delivery.ts` with its unit, integration and SQL tests, and `apps/delivery-success/app/(app)/projects/`. Three criteria the measurement scored as not met are therefore met on `main`, Phase 6 is 33% rather than 8%, and the total on `main` today is 96 met, 29 partly met, 48 not met: 64%. The decision that domain needed is still missing from `docs/decisions/decision-log.md`, so the schema is now on `main` without the approval the plan requires (DEC-01). #371 also changed the evidence behind B-68 and B-77. The other open branches were read at `pr-367` `797d73f` and `pr-368` `c0c0ece`; #365 at `9bdd9f5` was closed on 2026-12-24, and its one branch-only change is carried by #376.

**Amended 2026-12-24.** The owner answered eleven questions that day and the criteria set changed: nine rows left the plan and three were corrected. The decisions, the per-row changes and the before-and-after measurement are in `docs/architecture/general-plan.md` under "Owner decisions, 2026-12-24". Where this document and that amendment disagree, the amendment is current, and the rows below for the nine removed criteria are void.

**How to use it.** Every row has an ID. Put it in the issue or PR title (`B-16 research projects`) so a merge can flip the row. A row is finished when the closing step exists in the tree and its evidence cell points at the file, route or migration that proves it. Do not edit a percentage by hand; re-measure and replace section 2.

**Column meanings.** *Criterion* is the plan's own words, quoted. *Status* is partly met or not met, as measured. *Today* is what exists now, with the file, route or migration that shows it. *Closing step* names the artifact that finishes the criterion. *Decision* names an entry in section 3 when one is required, and `none` when the work can proceed on its own. *Size* uses the repository's own units: one decision, one doc, one file edit, one route, one migration, one package, one component, one workflow, one merge.

---

## 1. Start here

Seven items, in the order they should be taken. The rule behind the order is in section 4.

| # | Item | Why this one first | Phases moved | Risk | Size |
|---|---|---|---|---|---|
| 1 | **DEC-01**: the delivery domain decision, now that its code is already on `main` | #371 carried the delivery chain into `main` without the approval the plan requires. Either the decision is recorded, or 0041 and its code come out. It costs no code either way, and every remaining Phase 6 item depends on the answer. | P6, and unblocks B-29 | none | one decision |
| 2 | **B-68a**: fix the shared primary button contrast, then **B-77**: audit one authenticated route per app | A green gate with a stated defect in it is worse than a red one. Fixing it moves the accessibility half of two phases and removes the last exclusion that is not "not deployed". | P8, P9 | low | one design token, one workflow change |
| 3 | **B-01** integration inventory and **B-02** risk register | Two documents close Phase 0 completely, and the pnpm sweep already cites one of them by name. Nothing else in the plan can claim a clean baseline until they exist. | P0, P9 | low | one doc each |
| 4 | **B-43** merge #368, **B-31/B-32/B-36/B-37/B-38/B-40/B-41** merge #367 | Written, reviewed and green. Merging them moves Phase 4 from 43% to 59% and Phase 5 to 94% with no new code. | P4, P5 | low | two merges |
| 5 | **B-04** to **B-08**, the five Phase 2 gaps | Eleven packages with no README, no version policy, no tests for the one every app renders, and two packages missing. Cheap, unblocks every later phase's shared-code work. | P2 | low | 2 packages, 11 files, 2 decisions |
| 6 | **DEC-02** and **B-59** the D-009 switchover | Phase 8 and Phase 9's production-readiness row cannot move at all until one application is actually the deployed one, and that is one file plus a directory. The only high-risk item on this list, which is why the decision comes before the commit. | P8, P9 | high | one decision, one file, one app dir |
| 7 | **B-45**, **B-46**, **B-50**, then the DEC-10 set | After the decision, these are the eight delivery capabilities still open and the largest single-phase block left. | P6 | medium | 3 migrations and routes, 5 more if DEC-10 says in scope |

---

## 2. The measurement this is built from

For each phase, the criteria are the phase's own sentence plus, where the phase says "extract", "migrate" or "preserve", the capability list section 2 assigns to that phase's applications. Each criterion is checked against files, routes, migrations, workflows, tests and docs: met = 1, partly = 0.5, not met = 0. A phase percentage is that sum over its criteria count.

| Phase | Criteria | Met | Partly | Not met | At `ec4b707` | With the three branches then open |
|---|---|---|---|---|---|---|
| 0 Repository Discovery and No-Loss Baseline | 9 | 7 | 1 | 1 | 83% | 83% |
| 1 pnpm Migration | 17 | 16 | 1 | 0 | 97% | 97% |
| 2 Next.js Foundation | 14 | 9 | 2 | 3 | 71% | 71% |
| 3 Venture Studio and Market Research | 31 | 17 | 2 | 12 | 58% | 58% |
| 4 Solution Studio and Commercial Hub | 28 | 9 | 6 | 13 | 43% | 59% |
| 5 CRM & Sales | 18 | 15 | 2 | 1 | 89% | 94% |
| 6 Delivery & Success | 12 | 1 | 0 | 11 | 8% | 33% |
| 7 Growth & Operations | 18 | 15 | 1 | 2 | 86% | 86% |
| 8 Independent Deployments and CI/CD | 13 | 2 | 5 | 6 | 35% | 35% |
| 9 Final Reconciliation | 13 | 2 | 9 | 2 | 50% | 50% |
| **Total** | **173** | **93** | **29** | **51** | **62%** | **67%** |

62% counts a partly met criterion as half. Counting only met criteria, it is 54%.

**On `main` today** (`7aa15770`), after #371 carried the delivery chain in: Phase 6 is 33%, and the total is 96 met, 29 partly met, 48 not met, 64% (55% strict). The three that moved are listed under "Landed since the baseline" at the top of section 4.

Two things the measurement could not establish from the tree, and this document does not assume: whether the CI gates are green on any given commit (the tree carries no run status), and what the production database has actually applied (the repository ledger is not the database).

The backlog below holds 77 rows: the 29 partly met and 48 not met criteria that remain, one row each.

---

## 3. Decisions this backlog needs from the owner

Nothing in this section can be settled by an agent. Each entry says what it decides, what it unblocks and the recommended answer, with the reason. They are numbered so rows can point at them.

| ID | Decision | What it unblocks | Recommendation and why |
|---|---|---|---|
| DEC-01 | Does the delivery and client-success domain get approved, and with what scope? | B-45, B-46, B-50, B-29, and the status of the code already on `main` | Record the approval for handover, onboarding, delivery projects, milestones, deliverables and client documents, and defer support cases, SLA, customer health, renewal and expansion to DEC-10. The question is no longer hypothetical: `db/migrations/0041_delivery_projects.sql` and `api/_lib/delivery.ts` are on `main` through #371, with no entry in `docs/decisions/decision-log.md`. If the answer is no, 0041 and its code come out. If yes, the entry has to be written as an approval covering what is already on `main`, not as permission for future work: the code is there, the plan's Phase 6 line already describes it as implemented, and an entry that reads like a green light for later would leave the same gap open. |
| DEC-02 | Which application is the one deployed application under D-009, and when may the live site be cut over? | B-59, B-62, B-63, B-64, B-65, B-80 | `crm-sales`: it carries the routes the live users touch daily (13 routes, every CRM route the legacy app owns), so the cutover proves the migration where it matters. The low-risk alternative is `commercial-hub`, four routes. Either way the cutover needs a window the owner names. |
| DEC-03 | Package versioning: independent releases, or internal-only at `0.0.0`? | B-07 | Internal-only, recorded as the policy. Nothing is published to a registry; changesets would be ceremony. Recording it answers the criterion either way, and it is revisited if a package is ever published. |
| DEC-04 | Is section 3's target layout amended to the tree (`api/` and `db/` kept, workflows in `.github/workflows`, scripts in `scripts/`, no `infrastructure/`)? | B-08 | Amend the plan, do not create empty directories. Every future agent reading section 3 currently looks for directories that do not exist, and moving working CI to satisfy a diagram risks the gates for no gain. |
| DEC-05 | What happens to the Style Guide (`/style`, `src/features/style/StyleGuideView.tsx`)? | B-70 | Keep it, as one route in the shared shell behind the authenticated boundary, unlinked from navigation. Zero feature loss is the plan's first rule, and the acceptance matrix already says "preserve intended audience or get an explicit decision". The cost is one route; the alternative is a recorded drop. |
| DEC-06 | Idea categories and idea ownership: new fields, or answered by what exists? | B-09, B-10 | Answered by what exists. Categories are the sector taxonomy the service already carries (`sectorId`, `companyId`); ownership is the workspace, which D-002 keeps single-owner. The legacy app had neither field, so adding them would be new features, not migration. |
| DEC-07 | Do the commercial catalogue (products, services, templates) and a client-facing proposal acceptance page get approved? | B-33, B-34, B-35, B-40 | Yes to both, as one schema decision. A "Commercial Hub" with no catalogue is half a domain, and acceptance without a client-facing surface is a status nobody can set. The acceptance page is a new public URL, which is why it needs the decision, not just the code. |
| DEC-08 | Is the research project lifecycle approved as a new schema (projects, objectives, questions, hypotheses, findings, validation, conclusions, reports)? | B-15 to B-22 | Approve it. It is 8 of Phase 3's 12 missing criteria and the plan names every table. The condition the plan sets, verifying ownership, lifecycle, authorization and tenant boundaries first, is met by the design in `docs/domain/idea-aggregate.md` and the tenant-scoped pattern in 0040. |
| DEC-09 | May any of the five unclassified legacy `crmService` functions be recorded as superseded? | B-44 | Settled, recorded in B-42 and B-44 on 2026-12-27. `fetchNotifications` is `fetchWorkspaceReminders` (#372), `quickAddCompany` is in #368, `searchGlobalRecords` is restored and wired to the shell search (B-42), and `listCompaniesByIds` lives in `apps/market-research`. The four orphan names - `countContacts`, `listAllCompanies`, `queryCompanies`, `listContacts` - are each recorded against their paged replacement with zero live callers; none is deleted, the legacy app stays deployable until the phase-8 switchover. |
| DEC-10 | Does Phase 6 ship with projects, milestones and deliverables only, with support, SLA, health, renewal and expansion explicitly out of scope? | B-51, B-52, B-53, B-54, B-55 | Out of scope for now, recorded. Otherwise five capabilities stay "not met" indefinitely with nobody deciding whether they were ever wanted, which is how a plan rots. |
| DEC-11 | Is a solution target-state schema approved (alternatives, solution versions, approval)? | B-26, B-27, B-28 | Approve when the commercial work lands, not now. It is the same shape as the proposal aggregate and should follow it rather than invent a second pattern in parallel. |

---

## 4. The backlog, in order

**The ordering rule.** Each row is scored on how many phase percentages it moves, then on risk, then on size: an item that moves two phases with no code risk sits above an item that moves one phase and touches production. Where a row closes several criteria in one phase (a migration that answers eight capabilities), the criteria count is stated in the wave heading, because that is what moves a percentage.

Nine waves. Within a wave the rows are ordered the same way.

### Landed since the baseline

Three criteria the measurement scored as not met are met on `main` today. No row below asks for them again.

| Criterion (plan's words) | Where it landed |
|---|---|
| B-47 "Delivery Projects" | `db/migrations/0041_delivery_projects.sql` creates `crm.delivery_projects`; `api/_lib/delivery.ts` serves it, with `delivery.test.ts`, `delivery.integration.test.ts` and `delivery.sql.test.ts`; `apps/delivery-success/app/(app)/projects/page.tsx` renders it; `e2e/next/specs/delivery-success.journey.e2e.mjs` drives the chain into PostgreSQL. All on `main` at `7aa15770`, arriving with #371. |
| B-48 "Milestones" | The same migration (`crm.delivery_milestones`) and the same route. |
| B-49 "Deliverables" | The same migration (`crm.delivery_deliverables`) and the same route. |

What did not arrive with them is the decision: `docs/decisions/decision-log.md` holds D-001 to D-011 and none of them is a delivery entry, which is DEC-01. PR #365, opened to add exactly this, was closed on 2026-12-24 once the work was found on `main`; its only branch-only change, four locator rewrites to `getByLabel(..., { exact: true })` in the delivery journey, is carried by #376.

One note for whoever merges next, because this nearly went wrong twice: #372, which closes C-01 and most of B-42, was stacked on an older base, and at `0041cf7` a diff against `main` removed #371's audit changes, #374's demo guard and the whole delivery chain. It has since been rebased to `432319a` and no longer deletes anything `main` has. The principle is the one #365 taught: a branch opened before a merge that touches the same files is not ready until its diff against `main` stops showing other people's work as deletions.

### Wave 1. Already written, waiting on a merge

Moves Phase 4 (7 criteria), Phase 5 (1). No new code.

| ID | Criterion (plan's words) | Status | Today | Closing step | Decision | Size |
|---|---|---|---|---|---|---|
| B-31 | "Proposal Builder" | Partly | `ProposalSheet` in `apps/commercial-hub/features/websites/` is a website quote sheet; no persisted client proposal | Merge #367, which adds `db/migrations/0042_commercial_proposals.sql` and D-012 | none | one merge |
| B-32 | "Discounts" | Partly | Discount fields in the quote sheet only | #367 adds `discount_kind`, `discount_value`, `discount_reason`, `discount_actor` with the attribution constraint; then one terms screen | none | one merge |
| B-36 | "Proposal Versions" | Not met | None on `main` | #367 adds `version`, `supersedes_id` and the version constraint | none | one merge |
| B-37 | "Proposal Items" | Not met | None on `main`; #367 keeps priced lines inside `quote jsonb` | After #367, a line-item table if item-level reporting is wanted; the jsonb is enough for a quote, not for a catalogue | none | one migration |
| B-38 | "Commercial Terms" | Not met | None | #367 adds `currency`, `language`, `validity_days`; a terms document is a second step | none | one migration, then one doc |
| B-40 | "Proposal Acceptance" | Not met | #367 records `status`, `decided_at`, `decision_reason` | The client-facing acceptance page: one route, public, tokenised | DEC-07 | one route |
| B-41 | "Proposal Revision" | Not met | #367 adds `supersedes_id` and `commercial_proposals_supersedes_fk` | A "revise" action in `apps/commercial-hub` that creates the successor and closes the predecessor | none | one action |
| B-43 | "Quick Add" | Not met | `quickAddCompany` is absent from `main`; PR #368 adds `apps/crm-sales/features/quick-add/QuickAddDialog.tsx` and `app/quick-add.tsx` | Merge #368 | none | one merge |

### Wave 2. One document, more than one phase

Moves Phase 0 (2 criteria), Phase 8 (2), Phase 9 (1).

| ID | Criterion (plan's words) | Status | Today | Closing step | Decision | Size |
|---|---|---|---|---|---|---|
| B-01 | Phase 0: "integration inventory" | Met (2026-12-27) | `docs/architecture/migration/integration-inventory.md` now exists: 14 rows, one per provider/integration, each with its callback route, credential variable and owning app, seeded from the endpoint inventory and the four `docs/modules` files; ownership read from the `apps/*/features` tree; open follow-ups (Resend persistence, deletion fulfillment, token enforcement, payments, Express parity) listed at the end | none | one doc |
| B-02 | Phase 0: "risk register" | Met (2026-12-27) | `docs/migration/risk-register.md` now exists: 16 risks (R-01…R-16), each citing its evidence (gap-analysis rows, open-defects entries, D-004/D-010, cutover plan, phase-0 acceptance report). R-01's citation in the sweep resolves. Gate 0's open rows are tracked in R-02/R-05/R-06 | none | one doc |
| B-60 | Section 11: "app-specific environment variables" | Not met | One `.env.example` in the whole tree (`apps/market-research`); nothing deployed, so no environment is isolated | One `.env.example` per app plus a short environment contract in `docs/deployment/overview.md` | DEC-02 | 7 files, one doc |
| B-61 | Section 11: "API base URL; authentication callbacks; CORS and cookie behavior" | Not met | `packages/api-client/src/index.ts` exists and resolves a base URL; the behaviour is documented for the legacy deployment only | Extend `docs/deployment/overview.md` with the deployed app's base URL, callback path and cookie scope, then set them | DEC-02 | one doc |
| B-75 | Phase 9: "Update all architecture documentation" | Partly | Updated per PR, and #371 brought the Phase 6 line up to date, but the section is still stale in three places: the ledger line says 0039 (the tree has 0041), growth-operations "has no `/login` route" (the tree has `apps/growth-operations/app/sign-in/page.tsx`), and 10 routes for that app (the tree has 11) | Refresh that section to `0041` and the current route counts, and add this document to `docs/README.md`'s index | none | one doc |

### Wave 3. The Phase 2 foundation

Moves Phase 2 (5 criteria). Cheap, and every later phase consumes these packages.

| ID | Criterion (plan's words) | Status | Today | Closing step | Decision | Size |
|---|---|---|---|---|---|---|
| B-04 | Section 3: the thirteen named packages | Partly | 11 exist: `api-client`, `auth`, `contracts`, `design-tokens`, `i18n`, `shared-utils`, `telemetry`, `tenant-context`, `testing`, `typescript-config`, `ui`. `packages/permissions` and `packages/eslint-config` do not | `packages/permissions` with the workspace and permission predicates the seven `apps/*/app/(app)/layout.tsx` gates already apply, encoding today's single-owner rules only (D-002); `packages/eslint-config` exporting the root `eslint.config.mjs` rules as one flat config | none | 2 packages |
| B-05 | Section 3: "tests" | Partly | 6 of 11 have test files. `packages/ui`, `contracts`, `shared-utils`, `design-tokens`, `typescript-config` have none, and `ui` is the package every app renders | A Vitest suite for `packages/ui` (the shell and the primitives the apps use, with `packages/testing` already in place) and a snapshot test for the generated `packages/contracts/src/db-actions.ts` | none | 2 packages' suites |
| B-06 | Section 3: "documentation" | Not met | 0 of 11 packages have a README | 11 READMEs: owner, public exports, consumers, and the rule the package enforces | none | 11 files |
| B-07 | Section 3: "versioning strategy" | Not met | Every package is `0.0.0`; no changesets, no release policy | Record the policy in one decision, then a line in each README | DEC-03 | one decision |
| B-08 | Section 3: the `infrastructure/` target directory | Not met | No `infrastructure/`; workflows stay in `.github/workflows`, scripts in `scripts/` | Amend section 3 to the tree, or create the directory as thin pointers | DEC-04 | one decision, one doc edit |

### Wave 4. The delivery domain, after DEC-01

Moves Phase 6 (8 criteria). In this order: handover and onboarding attach to a delivery project, which now exists, and client documents attach to the project.

| ID | Criterion (plan's words) | Status | Today | Closing step | Decision | Size |
|---|---|---|---|---|---|---|
| B-45 | "Sales Handover" | Not met | None; `docs/domain/sales-customer-lifecycle.md` describes the lifecycle but nothing implements the handover | One action that creates a delivery project from a won opportunity, keeping the canonical `company_id` | DEC-01 | one action, one route |
| B-46 | "Client Onboarding" | Built | `0052`, `delivery-onboarding-start`, the onboarding list on `/projects` | An onboarding checklist on the delivery project, not a second entity | DEC-01 | one migration column set, one route section |
| B-50 | "Client Documents" | Not met | None | Reuse the attachments pattern already in `apps/crm-sales` (the company detail tab) against the project | DEC-01 | one route section, one upload path |
| B-51 | "Support Cases" | Not met | None | Out of scope unless DEC-10 says otherwise; if in scope, one migration plus one route | DEC-10 | one migration, one route |
| B-52 | "SLA Management" | Not met | None | Same as B-51 | DEC-10 | one migration |
| B-53 | "Customer Health" | Not met | None | Same as B-51 | DEC-10 | one migration, one route |
| B-54 | "Renewal" | Not met | None | Same as B-51 | DEC-10 | one migration |
| B-55 | "Expansion" | Not met | None | Same as B-51 | DEC-10 | one migration |

### Wave 5. The research domain

Moves Phase 3 (14 criteria, 12 of them missing outright). The largest single-phase block in the plan, and the one with the clearest shape: one migration, then routes.

| ID | Criterion (plan's words) | Status | Today | Closing step | Decision | Size |
|---|---|---|---|---|---|---|
| B-09 | "Idea Categories" | Partly | `apps/venture-studio/features/ideas/ideaService.ts` carries `sectorId` and `companyId`; no category taxonomy | Answer it with the sector taxonomy (DEC-06), or add a categories table | DEC-06 | one decision |
| B-10 | "Idea Ownership" | Not met | No owner field in `ideaService.ts`; the legacy `src/features/ideas/IdeasView.tsx` had none either | Answer it with the single-owner workspace (D-002) in the same decision | DEC-06 | one decision |
| B-11 | "Evaluation" | Not met | Zero matches for evaluation in `apps/venture-studio` | Evaluation fields on the idea aggregate: one migration plus a section on the idea detail route | none | one migration, one route section |
| B-12 | "Audit History" | Not met | No audit surface in `apps/venture-studio`; the pattern exists at `apps/crm-sales/features/companies/CompanyDetailView.tsx` (history tab) | The same read on the idea detail route | none | one route section |
| B-13 | "Attachments" | Not met | Zero matches in `apps/venture-studio`; the attachments tab is at `CompanyDetailView.tsx:904` | The same tab on the idea detail route | none | one route section |
| B-14 | "Evidence Library" | Met | `apps/market-research/app/(app)/evidence/page.tsx` reads `crm.evidence_sources` and the 0038 links through `evidence-library-page`, and records, cites and withdraws a source through three actions that each write their own audit row (`api/_lib/evidence.ts`) | Done | none | one route |
| B-15 | "Research Projects" | Met | One project per question worth asking, with a lifecycle (draft, active, concluded, archived) the API enforces: `db/migrations/0053_research_projects.sql`, `api/_lib/research.ts`, `apps/market-research/app/(app)/research/page.tsx` | Done | none | one migration, one route |
| B-16 | "Research Objectives" | Met | `crm.research_items` rows of kind `objective`, with an open, met or dropped state | Done | none | in B-15 |
| B-17 | "Research Questions" | Met | `crm.research_items` rows of kind `question`; a project cannot start without one | Done | none | in B-15 |
| B-18 | "Hypotheses" | Met | `crm.research_items` rows of kind `hypothesis`, whose state moves only by a recorded validation | Done | none | in B-15 |
| B-19 | "Research Findings" | Met | `crm.research_findings` with a certainty; a verified finding cites `crm.evidence_sources` rather than copying them | Done | none | in B-15 |
| B-20 | "Validation Results" | Met | `crm.research_validations`, an append-only history of tests against a hypothesis | Done | none | in B-15 |
| B-21 | "Research Conclusions" | Met | `crm.research_items` rows of kind `conclusion`; a project cannot conclude without one | Done | none | in B-15 |
| B-22 | "Research Reports" | Met | `apps/market-research/app/(app)/research/[id]/report/page.tsx` prints the project with every finding's certainty and sources | Done | none | one route |

### Wave 6. The rest of the commercial and solution target state

Moves Phase 4 (12 criteria).

| ID | Criterion (plan's words) | Status | Today | Closing step | Decision | Size |
|---|---|---|---|---|---|---|
| B-23 | "Problem-to-Solution Mapping" | Met | `db/migrations/0045_brief_proposal_link.sql` adds `produced_proposal_id` to the brief, workspace-qualified and unique per proposal; `solution-brief-link-proposal` sets or clears it with its audit row in the same statement, and `solution-brief-provenance` reads it back (`api/_lib/solutionProvenance.ts`) | Done | none | one migration |
| B-24 | "Solution Workspace" | Partly | `apps/solution-studio/app/(app)/solutions/page.tsx` is a read-only catalogue of workflow templates, and says so | A per-solution workspace: `/solutions/[id]` over a solution record | none | one route |
| B-25 | "Features" | Partly | Requirements carry a `kind`; there is no feature entity | A feature record under the brief, one migration plus a brief section | none | one migration |
| B-26 | "Alternatives" | Not met | Zero matches in `apps/solution-studio` | Alternatives table on the brief | DEC-11 | one migration |
| B-27 | "Solution Versions" | Not met | Zero matches | Version table and a version switch on the workspace | DEC-11 | one migration |
| B-28 | "Approval" (solution) | Not met | Zero matches | An approval transition on the brief, reusing the proposal status vocabulary | DEC-11 | one action |
| B-29 | "Delivery Blueprint" | Not met | Zero matches; depends on the delivery domain existing | A blueprint record that the handover action (B-45) reads | DEC-01 | one migration |
| B-30 | "Packages" (commercial) | Partly | `promo:bundle` in `apps/commercial-hub/features/websites/pricing.ts`; not a catalogue | A package row set in the catalogue schema (DEC-07) | DEC-07 | one seed, one screen |
| B-33 | "Product Catalog" | Not met | None; `docs/domain/website-pricing.md` covers tiers and add-ons only | A catalogue migration (products, services) plus `apps/commercial-hub/app/(app)/catalogue/page.tsx` | DEC-07 | one migration, one route |
| B-34 | "Service Catalog" | Not met | None | Same migration, same route | DEC-07 | in B-33 |
| B-35 | "Proposal Templates" | Not met | None | Template rows in the same schema, one screen | DEC-07 | in B-33 |
| B-39 | "Approval" (commercial, internal sign-off before issue) | Not met | #367 has draft, issued, accepted, declined, superseded; nothing between draft and issued | A review step on the proposal that records who issued it and when | none | one action |

### Wave 7. Deployment and the gates

Moves Phase 8 (9 criteria). The first three rows wait on DEC-02; the last six can start today.

| ID | Criterion (plan's words) | Status | Today | Closing step | Decision | Size |
|---|---|---|---|---|---|---|
| B-59 | Section 11: "Each application must have an independent deployment configuration", read under D-009 as one deployed application | Not met | `vercel.json` builds `pnpm run build` to `dist`, which is the legacy `src/`; no app has a `vercel.json`, a `Dockerfile` or an env file except `apps/market-research/.env.example` | The switchover commit: `vercel.json` `buildCommand` and `outputDirectory` point at the chosen app, and its `crons` and `rewrites` move into that app's directory | DEC-02 | one file, one app dir |
| B-62 | Section 11: "preview deployments" | Not met | `vercel.json` sets `git.deploymentEnabled` to `{"**": false, "main": true}` | Part of the switchover, or a deliberate recorded "no previews" | DEC-02 | in B-59 |
| B-63 | Section 11: "production deployments" | Not met | Nothing is deployed. The Vercel free-tier cap is recorded on #354 (2026-12-23) | B-59, then the first deploy of the chosen app | DEC-02 | in B-59 |
| B-64 | Section 11: "smoke tests" | Not met | None | One script per deployed app: health, then one authenticated route, run from the deploy workflow | none | one script, one workflow step |
| B-65 | Section 11: "health checks" | Partly | `api/health.ts` covers the legacy app only | One health route for the deployed app, or the same route extended | none | one route |
| B-66 | Section 11: "rollback" | Partly | Documented for the legacy Vercel deployment in `docs/deployment/overview.md` | Extend that section with the app's rollback, including the migration's down file | none | one doc |
| B-67 | Section 11: "deployment monitoring" | Partly | `.github/workflows/deploy-fallback.yml` (Cloudflare, and it says "Not runtime failover") plus `alerts:check` | One alert on the deployed app's error rate, and a line in the deployment doc saying what is watched | none | one doc, one config |
| B-68 | Section 10: the fourteen required checks | Met | 14 of 14 are now real gates. Accessibility: `#371` brought every app's sign-in screen into the audit, and the market-research exclusion is gone from `.github/workflows/a11y-browser.yml` (no `A11Y_APP_EXCLUDE`; market-research runs at `/login,/competitors`). The 3.27:1 that justified it was the light theme's `--accent` fill; the fix is in `packages/design-tokens/tokens.css` (line 295, `--primary: var(--accent-text)` in the light theme, with the 3.27:1 measured against the fill written in the comment), so a light sign-in now passes. SEO: `scripts/generate-public-seo.mjs` keeps the public legal pages indexable, and `tests/seo-static.test.ts` is a new source-level guard that walks every `apps/<app>/app/layout.tsx` from disk and asserts each carries `robots: { index: false, follow: false }` and a title, plus that the generator writes a `robots.txt`; it runs in the `vitest run` gate, so the app staying out of the index is now checked on every pull request. | Both closing steps are in the tree: the contrast fix (one design token) and the SEO guard (one test). The exclusion was already removed from the workflow; this row closes against the current tree. | none | closed |
| B-69 | Section 12: "path-based workflow execution" | Partly | `a11y-browser.yml` and `e2e.yml` filter on `apps/**`; `ci.yml` runs the full gate on every PR | Split `ci.yml` into per-app jobs, or record why the full gate is deliberate and leave it | none | one workflow |

### Wave 8. Reconciliation

Moves Phase 9 (10 criteria). This is the phase that says the migration is finished; nothing here is optional.

| ID | Criterion (plan's words) | Status | Today | Closing step | Decision | Size |
|---|---|---|---|---|---|---|
| B-70 | "every original route ... has a destination" | Partly | 19 of 20 legacy authenticated paths in `src/App.tsx` have one. `/style` (`src/features/style/StyleGuideView.tsx`) has none; `docs/architecture/migration/acceptance-matrix.md` assigns it to "Shared Platform (developer reference)" | The decision, then one route | DEC-05 | one decision, one route |
| B-71 | "every component" | Partly | `docs/architecture/frontend-component-reuse-inventory.md` exists; nothing verifies each row landed | A destination column in the reconciliation report, one line per inventory row | none | one doc |
| B-72 | "every workflow" | Partly | Catalogued in `docs/architecture/workflows-catalog-and-diagrams.md` and `docs/domain/workflow-engine.md`; no authoring or monitoring surface | B-57 and B-58, then a destination line per workflow | none | one doc, one route |
| B-73 | "every integration" | Partly | Same gap as B-01 | B-01 | none | one doc |
| B-74 | "every test" | Not met | The suites are intact (44 test files in `src`, 76 in `api`, 37 in `tests`, 68 in the apps), but the criterion is that each has a destination and no document records one | The reconciliation report's test section, one line per legacy file naming the app or package that now covers it | none | one doc |
| B-76 | "final security ... review" | Partly | `docs/security/*` are pre-migration audits of the legacy app. The demo-workspace hole in `api/_lib/solutions.ts` was found and fixed in #374 (`063f939a`) after the fact | A post-migration review covering the apps: auth boundaries, tenant scoping, demo read-only, and the four modules that repeat the demo guard | none | one doc |
| B-77 | "final ... accessibility ... review" | Partly | Post #371 the audit covers every app's sign-in screen, market-research excluded, and no authenticated screen anywhere | Extend the audit to one authenticated route per app; the workflow already refuses to count a login form as coverage | none | one workflow change |
| B-78 | "final ... performance ... review" | Partly | `docs/reports/performance-lcp-remediation.md` is legacy-only | LCP and CLS capture for the apps in the same audit run | none | one workflow change |
| B-79 | "final ... localization ... review" | Partly | `packages/i18n` and `test:next-locale` in CI; no review document | One doc: locale coverage per app, RTL evidence, and the strings still hard-coded | none | one doc |
| B-80 | "production-readiness review" | Not met | None | A readiness doc after B-59, following the plan's section 17 report list | DEC-02 | one doc |

### Wave 9. Small rows that do not fit a wave

Moves Phase 1 (1), Phase 5 (2), Phase 7 (3).

| ID | Criterion (plan's words) | Status | Today | Closing step | Decision | Size |
|---|---|---|---|---|---|---|
| B-03 | Section 5: "Run a repository-wide search for Bun references. Classify each result as..." | Partly | 172 tracked files still contain "bun", mostly historical reports and `docs/pr/`; `docs/migration/bun-to-pnpm-sweep.md` classifies all 139 pre-migration matches, but cites two files that are not in the tree: `docs/migration/risk-register.md` and `docs/migration/existing-behaviour-baseline.md` | Point both references at their real homes: the risk register is B-02, and the behaviour baseline is `docs/architecture/frontend-business-journey-baseline.md`. Leave the historical references alone | none | one file edit |
| B-42 | "Search" | Met | #372 adds `ShellCommandPalette` and `ShellSearchTrigger`, ported from the legacy `src/components/layout/CommandPalette.tsx`, and turns the shell's search on by default. Record search is now restored: `searchGlobalRecords` (`apps/crm-sales/features/crm/crmService.ts:234`) asks the server's `global-search` action, and `apps/crm-sales/app/shell-search.ts` (line 6) passes its rows to the palette, so it finds companies and contacts, not only destinations. Covered by `apps/crm-sales/app/shell-search.test.tsx`, which asserts the call fires on the typed term and that company/contact rows render. | Done in the tree: restored, wired to the shell search and tested, as above. The legacy `src/services/crmService.ts:2597` copy stays as the reference until the phase-8 switchover retires the legacy `src/` app. | DEC-09 | closed |
| B-44 | Phase 5: "service parity" | Met | Legacy `crmService` exports 45 functions; the apps' union covers the live set. Of the eight names that once existed nowhere, all eight are now settled in the tree (imports inventory taken 2026-12-27; the legacy app stays deployable until the switchover, so none is deleted now). One line each: `fetchNotifications` is `fetchWorkspaceReminders` (#372, `apps/crm-sales/features/crm/crmService.ts:190`); `quickAddCompany` is in #368 (`:1238`); `searchGlobalRecords` is restored and wired (B-42, `:234`); `listCompaniesByIds` is re-implemented in `apps/market-research/features/competitors/companies.ts:13` for the competitor's company links. The remaining four legacy names are orphans (zero live callers outside their own definition and tests) each with a paged replacement: `countContacts` (`src/services/crmService.ts:1726`) is replaced by the `totalCount` that `listContactsPage` (`apps/crm-sales/features/crm/crmService.ts:112`) returns to the contacts header; `listAllCompanies` (`:736`) and `queryCompanies` (`:752`) are replaced by `listCompaniesPage` (`:1047`), which moves the same filtering to the server's `companies-page` action; `listContacts` (`:1738`) is replaced by `listContactsPage` (`:112`). Deletion condition for all four: drop the legacy export only at the phase-8 switchover, when the legacy `src/` app is retired; none is superseded by name alone, each is named against its replacement and its (empty) consumer set. | Done: the five named in the plan's decision 9 (`countContacts`, `listAllCompanies`, `queryCompanies`, `fetchNotifications`, `searchGlobalRecords`) are classified above with replacement, consumers and deletion condition, and the two extra backlog names (`listCompaniesByIds`, `listContacts`) are recorded so the row closes. No code change; the legacy file is untouched pending switchover. | DEC-09 | closed |
| B-56 | "Communications Monitoring" | Met | A tab on `/reports` shows the outgoing queue, failures with their reason, stalled claims and paused domains through the read-only `comms-monitor` action (`api/_lib/comms.ts`) | Done | none | one route section |
| B-57 | "Workflow Monitoring" | Met | `apps/growth-operations/app/(app)/workflows/page.tsx` lists every started workflow by status and opens it, through `workflow-instance-page` (`api/_lib/workflows.ts`) | Done | none | one route |
| B-58 | "Automation Monitoring" | Not met | Same | An automation-rules tab on the same route | none | one route |

---

## 5. Cross-cutting requirements the phase criteria do not score

The plan asks for these outside the phases. They are listed so they cannot fall between rows. One is covered by an open PR, two are met in part, five need nothing.

| ID | Requirement (plan's words) | Today | Closing step | Size |
|---|---|---|---|---|
| C-01 | Section 1: preserve "Notifications, audit history, attachments and search" | **Covered by #372 (open), not yet on `main`.** #372 adds `packages/ui/src/shell/ShellNotifications.tsx`, rendered by `AppShell.tsx:431` when a host passes `notifications`; `apps/crm-sales/app/shell.tsx` feeds it from `fetchWorkspaceReminders` (`features/crm/crmService.ts:190`), which is the legacy `fetchNotifications` under a new name on the same `notifications` action. Still true: only crm-sales passes a source, so the other six render the header without a bell | Merge #372, rebased to `432319a`; see the note at the top of section 4 | none | in #372 |
| C-02 | Section 6: centralise "authentication client integration; session management; authenticated API client; workspace context; permission checks" | Met in part: `packages/auth` (session, login screen), `packages/tenant-context`, `packages/api-client`. Permission checks are not centralised, which is B-04 | B-04 | in B-04 |
| C-03 | Section 6: "The server determines the authenticated identity. Never trust browser-provided workspace_id." | Met: `docs/security/action-level-authorization-matrix.md`, the tenant-boundary check in CI, and the demo-workspace guard now repeated in four modules (channelFeeds, workMatching, delivery, solutions) | No action; revisit when a fifth module writes its own SQL | none |
| C-04 | Section 8: cross-app navigation preserving "relevant entity ID; return location" | Met in part: `packages/ui/src/shell/apps.ts` carries every app's base URL from `NEXT_PUBLIC_APP_URL_*`, and `packages/ui/src/shell/nav.ts` maps each item to its owner. Entity ID and return location are not carried across an app boundary | One addition to the nav helper when the first cross-app handoff is built (B-45) | one function |
| C-05 | Section 9: "no duplicated implementations across applications" | Met: one shell, one style layer, `check:boundaries` in CI. One exception is deliberate and guarded: two copies of `crmService.ts` (`check:crm-copies`) | No action; the copy is the reason B-44 exists | none |
| C-06 | Section 12: preserve and improve CI, CodeQL, labelling, releases, migration workflow, backup and restore | Met: 17 workflows, CodeQL, semgrep, label automation, release, `db-migrations.yml`, backup and restore drills under `docs/database/` | No action | none |
| C-07 | Section 13: project skills updated in both languages with the index regenerated | Met: 44 skills, 44 Arabic files, index at 44, `check:skill-refs` and `check:skills-index` in CI | No action | none |
| C-08 | Section 14: "Do not merge automatically" | Met after 2026-12-24: #374 was merged by the agent that wrote it, and the rule is now in that agent's standing instructions. Recorded here because the decision log has no entry for it | No action | none |

---

## 6. Where the plan and the tree disagree

Nine points, each with the file that shows it. They are not defects to fix in this document; they are the reason some rows are scored against the plan's text and some against an approved decision.

1. **Section 11 versus D-009.** Section 11 requires "Each application must have an independent deployment configuration". D-009 (2026-12-22) says one app in one Vercel project. Phase 8 still says "Configure all app deployments". Every row in wave 7 is scored against D-009, the only reading that matches an approved decision, and that shape is also not deployed: `vercel.json` still builds `src/`.
2. **The plan's amendment says the ledger runs to 0039.** `db/migrations/` carries `0040_solution_briefs.sql` (merged with #364) and `0041_delivery_projects.sql` (which arrived with #371).
3. **The amendment says growth-operations "has no `/login` route ... so the sign-in gap is still there".** The tree has `apps/growth-operations/app/sign-in/page.tsx`. The gap is closed under a different path name, and that app's route count is 11, not 10.
4. **Section 3 names `backend/` and `database/`.** The tree keeps `api/` and `db/`. Every agent reading section 3 looks for directories that do not exist.
5. **Section 3 lists thirteen packages; the tree has eleven.** The amendment says "eleven packages" and calls Phase 2 done, which papers over `permissions` and `eslint-config`.
6. **Section 2 gives the legal pages to Growth & Operations; the tree serves them from `apps/crm-sales`** (`/privacy-policy`, `/terms`, `/data-deletion`, `/data-deletion/confirmed`). The acceptance matrix and the routes disagree about the owner.
7. **Section 3 says "Do not create duplicated shared folders in every app"; the tree has two copies of `crmService.ts`** (2072 lines in crm-sales, 2321 in growth-operations) with a drift guard rather than one shared package. That is a deliberate choice and it is why B-44 has to exist.
8. **Phase 4 and Phase 6 both gate on a decision.** The commercial aggregate (#367) carries D-012. The delivery domain carries no entry at all, and since #371 its schema and code are on `main`, so the gate the plan sets was passed by a merge rather than by a decision.
9. **Phase 3's "with parity" is complete while section 2's capability lists are not.** Both are true: the legacy Ideas and competitor surfaces were extracted faithfully, and 12 of the 30 capabilities the plan names for those two apps exist nowhere.

---

## 7. Keeping this true

- A row flips when the closing artifact exists and the evidence cell is rewritten to point at it. Nothing else counts.
- Section 2 is replaced, not edited: re-measure at a named commit, then update the table and the total.
- When a wave is finished, delete its table rather than leaving a row of `met` behind. The document should shrink.
- If a decision in section 3 is answered, record it in `docs/decisions/decision-log.md` with the next free number and replace the recommendation here with the number.
