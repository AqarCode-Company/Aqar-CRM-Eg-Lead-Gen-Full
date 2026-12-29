# Execution backlog

**What this is.** The remaining work of `docs/architecture/general-plan.md`, one row per criterion that is not finished, ordered so the top of the list buys the most progress for the least risk. It is a map, not the work: no code changes here.

**Where the numbers come from.** A measurement of the plan against `main` at `ec4b707` (2026-12-24 10:22 +0200): 173 criteria across phases 0 to 9, of which 93 are met, 29 partly met and 51 not met. The method is in section 2, and it is the only place a percentage may be recomputed from.

**Since that commit.** `main` moved twice: `063f939a` (#374, the demo-workspace guard) and `7aa15770` (#371). #371 was stacked on the delivery branch, and its squash carried that work into `main` with it, so `main` now holds the delivery chain that #365 was opened to add: `db/migrations/0041_delivery_projects.sql`, `api/_lib/delivery.ts` with its unit, integration and SQL tests, and `apps/delivery-success/app/(app)/projects/`. Three criteria the measurement scored as not met are therefore met on `main`, Phase 6 is 33% rather than 8%, and the total on `main` today is 96 met, 29 partly met, 48 not met: 64%. The decision that domain needed is still missing from `docs/decisions/decision-log.md`, so the schema is now on `main` without the approval the plan requires (DEC-01). #371 also changed the evidence behind B-68 and B-77. The other open branches were read at `pr-367` `797d73f` and `pr-368` `c0c0ece`; #365 at `9bdd9f5` was closed on 2026-12-24, and its one branch-only change is carried by #376.

**Amended 2026-12-24.** The owner answered eleven questions that day and the criteria set changed: nine rows left the plan and three were corrected. The decisions, the per-row changes and the before-and-after measurement are in `docs/architecture/general-plan.md` under "Owner decisions, 2026-12-24". Where this document and that amendment disagree, the amendment is current, and the rows below for the nine removed criteria are void.

**Where it stands, 2026-12-29.** B-63 is met: the smoke test for `e87362e3980967aba7f8d65d1808ccd3fa015a73` passed against all seven live hosts ([run 52450083236](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/actions/runs/52450083236)). **B-80** (the final readiness review) is the one row still open. Every other row was last checked against the tree on 2026-12-27. Sections 1, 2 and 6 below are the state on 2026-12-24 and are kept as the record of that measurement; the row statuses in section 4 are current.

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
| DEC-02 | Which application is the one deployed application under D-009, and when may the live site be cut over? | B-59, B-62, B-63, B-64, B-65, B-80 | `crm-sales`: it carries the routes the live users touch daily (13 routes, every CRM route the legacy app owns), so the cutover proves the migration where it matters. The low-risk alternative is `commercial-hub`, four routes. Either way the cutover needs a window the owner names. **Answered 2026-12-27:** one project per application stays (D-017); the old application was removed the same day (D-018). |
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
| B-31 | "Proposal Builder" | Met (2026-12-27) | `/proposals` over `crm.commercial_proposals` (0042) | Done | none | one merge |
| B-32 | "Discounts" | Met (2026-12-27) | `discount_kind`, `discount_value`, `discount_reason` and `discount_actor` in 0042 | Done | none | one merge |
| B-36 | "Proposal Versions" | Met (2026-12-27) | `version` and `supersedes_id` in 0042 | Done | none | one merge |
| B-37 | "Proposal Items" | Met (2026-12-27) | Owner decision 7: the lines are the snapshot in `quote` | Done | none | one migration |
| B-38 | "Commercial Terms" | Met (2026-12-27) | `currency`, `language` and `validity_days` in 0042. There is no separate terms document | Done | none | one migration, then one doc |
| B-40 | "Proposal Acceptance" | Met (2026-12-27) | The client accepts or declines on `/offer` from a private link (D-016, migration 0055); the owner can also record it | Done | DEC-07 | one route |
| B-41 | "Proposal Revision" | Met (2026-12-27) | `commercial-proposal-revise` | Done | none | one action |
| B-43 | "Quick Add" | Met (2026-12-27) | `apps/crm-sales/app/quick-add.tsx` with its test | Done | none | one merge |

### Wave 2. One document, more than one phase

Moves Phase 0 (2 criteria), Phase 8 (2), Phase 9 (1).

| ID | Criterion (plan's words) | Status | Today | Closing step | Decision | Size |
|---|---|---|---|---|---|---|
| B-01 | Phase 0: "integration inventory" | Met (2026-12-27) | `docs/architecture/migration/integration-inventory.md` now exists: 14 rows, one per provider/integration, each with its callback route, credential variable and owning app, seeded from the endpoint inventory and the four `docs/modules` files; ownership read from the `apps/*/features` tree; open follow-ups (Resend persistence, deletion fulfillment, token enforcement, payments, Express parity) listed at the end | none | one doc |
| B-02 | Phase 0: "risk register" | Met (2026-12-27) | `docs/migration/risk-register.md` now exists: 16 risks (R-01…R-16), each citing its evidence (gap-analysis rows, open-defects entries, D-004/D-010, cutover plan, phase-0 acceptance report). R-01's citation in the sweep resolves. Gate 0's open rows are tracked in R-02/R-05/R-06 | none | one doc |
| B-60 | Section 11: "app-specific environment variables" | Met (2026-12-27) | One `.env.example` per app and the environment contract in `docs/deployment/overview.md` | Done | DEC-02 | 7 files, one doc |
| B-61 | Section 11: "API base URL; authentication callbacks; CORS and cookie behavior" | Met (2026-12-27) | "What runs today" in `docs/deployment/overview.md`: the API base URL, the allowed origins and the sign-in session | Done | DEC-02 | one doc |
| B-75 | Phase 9: "Update all architecture documentation" | Met (2026-12-27) | The general plan carries a dated state section and this document is indexed | Done | none | one doc |

### Wave 3. The Phase 2 foundation

Moves Phase 2 (5 criteria). Cheap, and every later phase consumes these packages.

| ID | Criterion (plan's words) | Status | Today | Closing step | Decision | Size |
|---|---|---|---|---|---|---|
| B-04 | Section 3: the thirteen named packages | Met (2026-12-27) | `packages/permissions` holds the workspace and session predicates every app gate applies, with tests. `packages/eslint-config` is replaced by Oxlint over `apps` and `packages` (D-014) | Done | none | 2 packages |
| B-05 | Section 3: "tests" | Met (2026-12-27) | `packages/ui`, `shared-utils` and `api-client` carry their own suites; the generated action list is held by `tests/contracts.test.ts`. `design-tokens` and `typescript-config` hold no logic; `tests/style-tokens.test.ts` and `tests/tsconfig-strict.test.ts` guard them | Done | none | 2 packages' suites |
| B-06 | Section 3: "documentation" | Met (2026-12-27) | All twelve packages have a README, enforced by `scripts/check-package-contract.mjs` | Done | none | 11 files |
| B-07 | Section 3: "versioning strategy" | Left the plan (2026-12-27) | Answered by `docs/engineering/versioning.md` (general plan, "What the decisions change") | Done | DEC-03 | one decision |
| B-08 | Section 3: the `infrastructure/` target directory | Left the plan (2026-12-27) | Owner decision 4: section 3 follows the real tree | Done | DEC-04 | one decision, one doc edit |

### Wave 4. The delivery domain, after DEC-01

Moves Phase 6 (8 criteria). In this order: handover and onboarding attach to a delivery project, which now exists, and client documents attach to the project.

| ID | Criterion (plan's words) | Status | Today | Closing step | Decision | Size |
|---|---|---|---|---|---|---|
| B-45 | "Sales Handover" | Met (2026-12-27) | `apps/delivery-success/features/projects/WonOpportunities.tsx` starts a project from a won opportunity; 0054 keeps it to one project per opportunity | Done | DEC-01 | one action, one route |
| B-46 | "Client Onboarding" | Built | `0052`, `delivery-onboarding-start`, the onboarding list on `/projects` | An onboarding checklist on the delivery project, not a second entity | DEC-01 | one migration column set, one route section |
| B-50 | "Client Documents" | Met (2026-12-27) | `ProjectDocuments.tsx` over the attachments actions | Done | DEC-01 | one route section, one upload path |
| B-51 | "Support Cases" | Left the plan (2026-12-27) | Owner decision 10: deferred as its own feature | Done | DEC-10 | one migration, one route |
| B-52 | "SLA Management" | Met at project level (2026-12-27) | `sla_target_days` (0041). Account-level SLA is deferred by owner decision 10 | Done | DEC-10 | one migration |
| B-53 | "Customer Health" | Met at project level (2026-12-27) | `health` (0041). Account-level health is deferred by owner decision 10 | Done | DEC-10 | one migration, one route |
| B-54 | "Renewal" | Left the plan (2026-12-27) | Owner decision 10: deferred as its own feature | Done | DEC-10 | one migration |
| B-55 | "Expansion" | Left the plan (2026-12-27) | Owner decision 10: deferred as its own feature | Done | DEC-10 | one migration |

### Wave 5. The research domain

Moves Phase 3 (14 criteria, 12 of them missing outright). The largest single-phase block in the plan, and the one with the clearest shape: one migration, then routes.

| ID | Criterion (plan's words) | Status | Today | Closing step | Decision | Size |
|---|---|---|---|---|---|---|
| B-09 | "Idea Categories" | Met (2026-12-27) | Owner decision 6: the sector taxonomy is the category (`sectorId` in `apps/venture-studio/features/ideas/ideaService.ts`) | Done | DEC-06 | one decision |
| B-10 | "Idea Ownership" | Met (2026-12-27) | Owner decision 6 and D-002: the workspace is the owner | Done | DEC-06 | one decision |
| B-11 | "Evaluation" | Met (2026-12-27) | Migration 0044 and the `idea-evaluate` action, on `/ideas/[id]` | Done | none | one migration, one route section |
| B-12 | "Audit History" | Met (2026-12-27) | `apps/venture-studio/features/ideas/ideaHistory.ts` on `/ideas/[id]` | Done | none | one route section |
| B-13 | "Attachments" | Met (2026-12-27) | `apps/venture-studio/features/ideas/ideaAttachments.ts` on `/ideas/[id]` | Done | none | one route section |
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
| B-24 | "Solution Workspace" | Met (2026-12-27) | `/solutions/[id]` (`SolutionDetailView.tsx`) is the workspace of one solution | Done | none | one route |
| B-25 | "Features" | Met (2026-12-27) | Migration 0047 and the three `solution-feature*` actions | Done | none | one migration |
| B-26 | "Alternatives" | Met (2026-12-27) | Migration 0049 and `SolutionVersionsPanel.tsx`: a brief is saved as a named alternative and two are compared (#459) | Done | DEC-11 | one migration |
| B-27 | "Solution Versions" | Met (2026-12-27) | The same migration and panel (#459) | Done | DEC-11 | one migration |
| B-28 | "Approval" (solution) | Met (2026-12-27) | The brief status carries `approved` (0040), as owner decision 11 records | Done | DEC-11 | one action |
| B-29 | "Delivery Blueprint" | Met (2026-12-27) | Migrations 0047 and 0048 and the `solution-blueprint*` actions | Done | DEC-01 | one migration |
| B-30 | "Packages" (commercial) | Left the plan (2026-12-27) | Owner decision 7: tiers plus add-ons are the package | Done | DEC-07 | one seed, one screen |
| B-33 | "Product Catalog" | Met (2026-12-27) | Migration 0050 and `CommercialCatalogPicker.tsx` (#459) | Done | DEC-07 | one migration, one route |
| B-34 | "Service Catalog" | Met (2026-12-27) | The same catalogue holds services (#459) | Done | DEC-07 | in B-33 |
| B-35 | "Proposal Templates" | Met (2026-12-27) | `crm.commercial_proposal_templates` (migration 0055), on the proposals screen | Done | DEC-07 | in B-33 |
| B-39 | "Approval" (commercial, internal sign-off before issue) | Met (2026-12-27) | A draft needs internal approval before it is issued, and an edit clears it (0050, #459) | Done | none | one action |

### Wave 7. Deployment and the gates

Moves Phase 8 (9 criteria). The first three rows wait on DEC-02; the last six can start today.

| ID | Criterion (plan's words) | Status | Today | Closing step | Decision | Size |
|---|---|---|---|---|---|---|
| B-59 | Section 11: "Each application must have an independent deployment configuration" | Met (2026-12-27) | Every app has its own `vercel.json` and Vercel project, which is what section 11 asked for. The owner approved it as D-017, which replaces D-009. See "What runs today" in `docs/deployment/overview.md` | See the evidence | DEC-02 | one file, one app dir |
| B-62 | Section 11: "preview deployments" | Met (2026-12-27) | No previews, on purpose, with the reason in `docs/deployment/overview.md` | Done | DEC-02 | in B-59 |
| B-63 | Section 11: "production deployments" | Met (2026-12-29) | On 2026-12-29 all seven live application hosts served `e87362e3980967aba7f8d65d1808ccd3fa015a73` on `/health`, and `node scripts/smoke-deployed.mjs --commit=e87362e3980967aba7f8d65d1808ccd3fa015a73` exited 0 (one address, API CORS and the public prices endpoint also passed). The same smoke workflow passed for that commit in [run 52450083236](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/actions/runs/52450083236) | Done | DEC-02 | in B-59 |
| B-64 | Section 11: "smoke tests" | Met (2026-12-27) | `scripts/smoke-deployed.mjs`, run every six hours by `.github/workflows/smoke-deployed.yml` | Done | none | one script, one workflow step |
| B-65 | Section 11: "health checks" | Met (2026-12-27) | `/health` in every app names the app, its commit and the API it calls; `/api/health` stays the API's own | Done | none | one route |
| B-66 | Section 11: "rollback" | Met (2026-12-27) | "Rolling back" in `docs/deployment/overview.md`, database included. It has not been rehearsed on production | Done | none | one doc |
| B-67 | Section 11: "deployment monitoring" | Met (2026-12-27) | The scheduled smoke run fails and notifies; `docs/deployment/overview.md` says what is watched and what is not | Done | none | one doc, one config |
| B-68 | Section 10: the fourteen required checks | Met | 14 of 14 are now real gates. Accessibility: `#371` brought every app's sign-in screen into the audit, and the market-research exclusion is gone from `.github/workflows/a11y-browser.yml` (no `A11Y_APP_EXCLUDE`; market-research runs at `/login,/competitors`). The 3.27:1 that justified it was the light theme's `--accent` fill; the fix is in `packages/design-tokens/tokens.css` (line 295, `--primary: var(--accent-text)` in the light theme, with the 3.27:1 measured against the fill written in the comment), so a light sign-in now passes. SEO: `scripts/generate-public-seo.mjs` keeps the public legal pages indexable, and `tests/seo-static.test.ts` is a new source-level guard that walks every `apps/<app>/app/layout.tsx` from disk and asserts each carries `robots: { index: false, follow: false }` and a title, plus that the generator writes a `robots.txt`; it runs in the `vitest run` gate, so the app staying out of the index is now checked on every pull request. | Both closing steps are in the tree: the contrast fix (one design token) and the SEO guard (one test). The exclusion was already removed from the workflow; this row closes against the current tree. | none | closed |
| B-69 | Section 12: "path-based workflow execution" | Met (2026-12-27) | Recorded as deliberate in `docs/deployment/overview.md`: `ci.yml` runs the full gate on every pull request | Done | none | one workflow |

### Wave 8. Reconciliation

Moves Phase 9 (10 criteria). This is the phase that says the migration is finished; nothing here is optional.

| ID | Criterion (plan's words) | Status | Today | Closing step | Decision | Size |
|---|---|---|---|---|---|---|
| B-70 | "every original route ... has a destination" | Met (2026-12-27) | `/style` in `apps/crm-sales`, behind the session and in no menu (owner decision 5) | Done | DEC-05 | one decision, one route |
| B-71 | "every component" | Left the plan (2026-12-27) | The route reconciliation carries it (general plan, "What the decisions change") | Done | none | one doc |
| B-72 | "every workflow" | Met (2026-12-27) | [Reconciliation](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/blob/64d9b0fbd49ba307d3641fca39a128eeba1ce184/docs/architecture/migration/reconciliation.md), section 1 | Done | none | one doc, one route |
| B-73 | "every integration" | Met (2026-12-27) | `docs/architecture/integration-inventory.md` | Done | none | one doc |
| B-74 | "every test" | Met (2026-12-27) | [Reconciliation](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/blob/64d9b0fbd49ba307d3641fca39a128eeba1ce184/docs/architecture/migration/reconciliation.md), section 3: every legacy test file with the test that now covers it. Sixteen suites that existed only in `src/` were carried over | Done | none | one doc |
| B-76 | "final security ... review" | Met (2026-12-27) | `docs/reports/post-migration-review.md`, section 1. It found missing browser headers and six actions that wrote in the demo workspace; both are fixed with tests | Done | none | one doc |
| B-77 | "final ... accessibility ... review" | Met (2026-12-27) | `.github/workflows/a11y-browser.yml` signs in to every app and audits at least one screen behind the session | Done | none | one workflow change |
| B-78 | "final ... performance ... review" | Met (2026-12-27) | The same audit records layout shift and paint time per app screen. Production numbers need the deployed sites, which is named in `docs/reports/post-migration-review.md` | Done | none | one workflow change |
| B-79 | "final ... localization ... review" | Met (2026-12-27) | `docs/reports/post-migration-review.md`, section 3 | Done | none | one doc |
| B-80 | "production-readiness review" | Not met (2026-12-27) | Waits for the latest `main` on the deployed sites and a signed-in walkthrough | A readiness document after both | DEC-02 | one doc |

### Wave 9. Small rows that do not fit a wave

Moves Phase 1 (1), Phase 5 (2), Phase 7 (3).

| ID | Criterion (plan's words) | Status | Today | Closing step | Decision | Size |
|---|---|---|---|---|---|---|
| B-03 | Section 5: "Run a repository-wide search for Bun references. Classify each result as..." | Met (2026-12-27) | Both citations in the sweep (removed after it finished; see Git history) pointed at documents in the tree: `risk-register.md` and `docs/architecture/frontend-business-journey-baseline.md`. The historical references stay as they were | Done | none | one file edit |
| B-42 | "Search" | Met | #372 adds `ShellCommandPalette` and `ShellSearchTrigger`, ported from the legacy `src/components/layout/CommandPalette.tsx`, and turns the shell's search on by default. Record search is now restored: `searchGlobalRecords` (`apps/crm-sales/features/crm/crmService.ts:234`) asks the server's `global-search` action, and `apps/crm-sales/app/shell-search.ts` (line 6) passes its rows to the palette, so it finds companies and contacts, not only destinations. Covered by `apps/crm-sales/app/shell-search.test.tsx`, which asserts the call fires on the typed term and that company/contact rows render. | Done in the tree: restored, wired to the shell search and tested, as above. The legacy `src/services/crmService.ts:2597` copy stays as the reference until the phase-8 switchover retires the legacy `src/` app. | DEC-09 | closed |
| B-44 | Phase 5: "service parity" | Met | Legacy `crmService` exports 45 functions; the apps' union covers the live set. Of the eight names that once existed nowhere, all eight are now settled in the tree (imports inventory taken 2026-12-27; the legacy app stays deployable until the switchover, so none is deleted now). One line each: `fetchNotifications` is `fetchWorkspaceReminders` (#372, `apps/crm-sales/features/crm/crmService.ts:190`); `quickAddCompany` is in #368 (`:1238`); `searchGlobalRecords` is restored and wired (B-42, `:234`); `listCompaniesByIds` is re-implemented in `apps/market-research/features/competitors/companies.ts:13` for the competitor's company links. The remaining four legacy names are orphans (zero live callers outside their own definition and tests) each with a paged replacement: `countContacts` (`src/services/crmService.ts:1726`) is replaced by the `totalCount` that `listContactsPage` (`apps/crm-sales/features/crm/crmService.ts:112`) returns to the contacts header; `listAllCompanies` (`:736`) and `queryCompanies` (`:752`) are replaced by `listCompaniesPage` (`:1047`), which moves the same filtering to the server's `companies-page` action; `listContacts` (`:1738`) is replaced by `listContactsPage` (`:112`). Deletion condition for all four: drop the legacy export only at the phase-8 switchover, when the legacy `src/` app is retired; none is superseded by name alone, each is named against its replacement and its (empty) consumer set. | Done: the five named in the plan's decision 9 (`countContacts`, `listAllCompanies`, `queryCompanies`, `fetchNotifications`, `searchGlobalRecords`) are classified above with replacement, consumers and deletion condition, and the two extra backlog names (`listCompaniesByIds`, `listContacts`) are recorded so the row closes. No code change; the legacy file is untouched pending switchover. | DEC-09 | closed |
| B-56 | "Communications Monitoring" | Met | A tab on `/reports` shows the outgoing queue, failures with their reason, stalled claims and paused domains through the read-only `comms-monitor` action (`api/_lib/comms.ts`) | Done | none | one route section |
| B-57 | "Workflow Monitoring" | Met | `apps/growth-operations/app/(app)/workflows/page.tsx` lists every started workflow by status and opens it, through `workflow-instance-page` (`api/_lib/workflows.ts`) | Done | none | one route |
| B-58 | "Automation Monitoring" | Met (2026-12-27) | The automatic work tab on `/workflows` shows scheduled posts, calendar pulls, jobs and stale claims through `automation-monitor` (`api/_lib/automationMonitor.ts`), with a browser journey | Done | none | one route |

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

1. **Section 11 versus D-009.** Section 11 requires "Each application must have an independent deployment configuration". D-009 (2026-12-22) says one app in one Vercel project. Phase 8 still says "Configure all app deployments". Every row in wave 7 is scored against D-009, the only reading that matches an approved decision, and that shape is also not deployed: `vercel.json` still builds `src/`. *Settled 2026-12-27: D-017 keeps section 11's reading.*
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
