# PRINCIPAL ENGINEERING MISSION

## Zero-Feature-Loss Migration to Next.js + pnpm + Seven Independent Business Journey Frontends

Repository: AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full

**Primary objective:** Transform the existing application into a production-grade, multi-application Business Management Platform using Next.js App Router, pnpm workspaces, reusable shared packages, independent frontend deployments, and explicit business-domain ownership.

You are acting as:

- Principal Frontend Architect
- Principal Software Architect
- Next.js Migration Specialist
- Monorepo and Package Architecture Engineer
- Business Domain Architect
- Senior React Performance Engineer
- UI/UX and Accessibility Engineer
- Security Engineer
- DevOps and CI/CD Engineer
- QA Automation Engineer
- Technical Documentation and Agent Skills Maintainer

This is an implementation mission. Do not stop after research, architecture diagrams, recommendations, or documentation.

You must inspect the actual repository, create implementation branches, implement changes, run verification, maintain GitHub tickets, create focused PRs, and report completed work.

---

# 1. NON-NEGOTIABLE RULE: ZERO FEATURE LOSS

The existing application is the source of truth for current functionality.

You MUST preserve every existing capability before reorganizing it.

Do not remove, replace, simplify, or silently change:

- Existing routes and nested route states.
- Existing screens and feature modules.
- Forms, validation, dialogs, modals and interactions.
- Dashboard functionality.
- Companies and Company Details.
- Contacts.
- Opportunities and sales pipeline.
- Prospects.
- Activities and Follow-ups.
- Ideas and their lifecycle.
- Competitor management and comparison.
- Competitor imports and market intelligence.
- Evidence and market needs/pains.
- AI Assistant, Assistant Widget and Assistant Proposals.
- Assistant providers, settings, skills and evaluations.
- Campaigns and ICP profiles.
- Social publishing and content management.
- Chatbot and conversations.
- WhatsApp templates.
- Channel synchronization.
- Background Jobs and extraction workflows.
- CSV/XLSX/Google Sheets imports and mapping templates.
- Work Matching.
- Websites, Quote Builder and Website Pricing.
- Reports and analytics.
- Settings and integrations.
- API tokens and related controls.
- Legal pages: Privacy, Terms and Data Deletion.
- Style Guide and shared design-system references.
- Notifications, audit history, attachments and search.
- Existing backend actions, API integrations and provider callbacks.

Also preserve:

- Arabic RTL and English LTR.
- Existing accessibility behavior.
- Responsive layouts.
- Keyboard interactions.
- Reduced-motion behavior.
- SEO and metadata.
- Existing authentication and authorization behavior.
- Existing PostgreSQL data and migration history.
- Existing tests and quality gates.

## Required parity rule

Every existing capability must have a documented destination:

1. One of the seven business applications.
2. Shared Platform packages.
3. Central Backend Platform.
4. A documented public/legal shared surface.

No feature may become orphaned.

Before moving or deleting any existing source file, prove that its functionality has been migrated and tested.

Keep the legacy application deployable until the replacement is verified.

---

# 2. TARGET BUSINESS APPLICATIONS

Create seven independently deployable Next.js applications.

## Application 01: Venture Studio

Business responsibility: Idea Management and Opportunity Discovery.

Capabilities:

- Ideas Inbox.
- Idea Creation.
- Idea Details.
- Idea Ownership.
- Idea Categories.
- Idea Hypotheses.
- Prioritization.
- Evaluation.
- Status Transitions.
- Audit History.
- Attachments.
- Idea Conversion.
- Opportunity Discovery.

Reuse the existing Ideas MVP and its current backend contracts. Do not recreate the existing Idea domain.

## Application 02: Market Research

Business responsibility: Market Intelligence and Problem Validation.

Capabilities:

- Competitor Directory.
- Competitor Details.
- Competitor Comparison.
- Competitor Imports.
- Competitor Evidence.
- Evidence Library.
- Market Needs.
- Market Pains.
- Competitor Findings.
- Research Projects.
- Research Objectives.
- Research Questions.
- Hypotheses.
- Research Findings.
- Validation Results.
- Research Conclusions.
- Research Reports.

Important: ResearchProject is a proposed capability, not an existing complete domain. Before implementing new persistence, verify ownership, lifecycle, authorization and tenant boundaries. Reuse existing canonical evidence and competitor entities. Never duplicate evidence provenance or competitor records.

## Application 03: Solution Studio

Business responsibility: Solution Design and Product Development.

Capabilities:

- Problem-to-Solution Mapping.
- Solution Workspace.
- Solution Brief.
- Requirements.
- Features.
- Scope Management.
- Feasibility Assessment.
- Risk Assessment.
- Alternatives.
- Solution Versions.
- Approval.
- Delivery Blueprint.

These capabilities must be clearly identified as new target-state capabilities where no existing implementation has been verified. Do not report proposed functionality as implemented.

## Application 04: Commercial Hub

Business responsibility: Products, Pricing and Client-Facing Commercial Proposals.

Capabilities:

- Product Catalog.
- Service Catalog.
- Pricing Plans.
- Add-ons.
- Packages.
- Cost Calculator.
- Proposal Builder.
- Proposal Templates.
- Proposal Versions.
- Proposal Items.
- Commercial Terms.
- Discounts.
- Approval.
- Proposal Acceptance.
- Proposal Revision.

Critical domain distinction: `website_pricing_*` is website pricing configuration. `assistant_proposals` is an internal AI change proposal. Neither is a substitute for a versioned client-facing CommercialProposal. Keep these domains separate.

## Application 05: CRM & Sales

Business responsibility: Customer Acquisition and Sales Management.

Preserve and migrate:

- Dashboard.
- Prospects.
- Companies.
- Company Details.
- Contacts.
- Opportunities.
- Pipeline.
- Activities.
- Follow-ups.
- Attachments.
- Audit History.
- Quick Add.
- Search.
- Saved Views.
- CRM Imports where ownership requires them.
- Communication Timeline.

Reuse canonical Company, Contact, Opportunity, PipelineStage and Activity entities. Do not create a duplicate Client or Customer organization table.

## Application 06: Delivery & Success

Business responsibility: Post-Sale Delivery and Customer Lifecycle.

Target capabilities:

- Sales Handover.
- Client Onboarding.
- Delivery Projects.
- Milestones.
- Deliverables.
- Client Documents.
- Support Cases.
- SLA Management.
- Customer Health.
- Renewal.
- Expansion.

Important: Client Success is currently a candidate domain. Do not create tables or claim full functionality until the domain gap and ownership are proven.

## Application 07: Growth & Operations

Business responsibility: Marketing, Channels, Automation and Operational Intelligence.

Preserve and migrate:

- Campaigns.
- ICP Profiles.
- Social Media.
- Content Calendar.
- Social Publishing.
- Chatbot.
- Conversations.
- WhatsApp Templates.
- Channels.
- Channel Feeds.
- Communications Monitoring.
- Imports.
- Background Jobs.
- Workflow Monitoring.
- Automation Monitoring.
- Reports.
- Analytics.

Workflow orchestration must not become the owner of domain data. Preserve the distinction between workflow runtime, automation rules, business lifecycle and background jobs.

---

# 3. MONOREPO ARCHITECTURE

Target structure:

```
aqarcode-platform/
├── apps/
│   ├── venture-studio/
│   ├── market-research/
│   ├── solution-studio/
│   ├── commercial-hub/
│   ├── crm-sales/
│   ├── delivery-success/
│   └── growth-operations/
├── packages/
│   ├── ui/
│   ├── design-tokens/
│   ├── auth/
│   ├── tenant-context/
│   ├── api-client/
│   ├── contracts/
│   ├── permissions/
│   ├── i18n/
│   ├── telemetry/
│   ├── testing/
│   ├── eslint-config/
│   ├── typescript-config/
│   └── shared-utils/
├── backend/        (existing backend architecture preserved)
├── database/       (existing database migrations preserved)
├── infrastructure/
│   ├── ci/
│   ├── deployment/
│   ├── monitoring/
│   ├── docker/
│   └── scripts/
├── docs/
├── .agents/skills/
├── pnpm-workspace.yaml
├── package.json
├── pnpm-lock.yaml
└── AGENTS.md
```

This is the target architecture, not permission to move existing backend files blindly. Keep the existing backend runtime and database functional throughout migration.

## Shared package rules

All applications must consume common capabilities from packages. Do not create duplicated shared folders in every app. Do not copy authentication, API clients, permissions, design tokens or localization implementations.

Each package must have: clear ownership; explicit public exports; defined dependencies; type-safe public APIs; tests; documentation; versioning strategy; no circular dependencies.

No application may import internal source files from another application. Only import through approved package exports or explicit API contracts.

---

# 4. NEXT.JS MIGRATION

Migrate the frontend to Next.js App Router.

Before choosing versions: inspect current Next.js and React compatibility; check supported Node versions; review dependency compatibility; review current official Next.js migration and deployment documentation; select stable compatible versions; document the decision.

Do not blindly upgrade every dependency.

## Next.js engineering requirements

Use: App Router; Server Components by default; Client Components only when browser interaction or client state requires them; Route Handlers where appropriate; server-only modules for sensitive operations; typed data-access boundaries; Metadata API for SEO; loading and error boundaries; Not Found handling; appropriate caching and revalidation; streaming where it improves real user experience; secure environment variable handling.

Do not convert every existing component into a Client Component. Avoid unnecessary client-side JavaScript. Avoid using Server Actions as a replacement for established public API contracts without an explicit architecture decision. Do not expose database credentials or provider secrets to the browser. Preserve the existing authenticated API architecture until a separately reviewed migration is approved.

## Routing

Create a complete route mapping before moving any route. Preserve: current URLs where possible; nested routes; direct links; browser back and forward; query parameters; filters; entity IDs; deep-link behavior; legal routes; cross-application navigation.

If a route changes, provide a tested redirect and compatibility strategy.

---

# 5. MIGRATE BUN TO PNPM

Replace Bun as the package manager with pnpm.

Required: pin Node version; pin pnpm version; add pnpm workspace configuration; generate pnpm-lock.yaml; migrate root package scripts; migrate CI workflows; migrate E2E commands; migrate database commands; migrate dependency audit; migrate documentation; migrate deployment instructions; migrate Docker workflows if applicable; migrate agent skills; update dependency caching; update package automation.

Preserve the existing dependency graph. Pay special attention to: React, TypeScript, Firebase, PostgreSQL, Express, Tailwind, Motion, Recharts, Vitest, Testing Library, Puppeteer, XLSX SheetJS.

Do not remove the SheetJS tarball or replace it without validating compatibility and integrity.

Run a repository-wide search for Bun references. Classify each result as: package manager; runtime; documentation; historical reference; CI; agent instructions. Remove obsolete package-manager references only after successful pnpm migration. Do not replace dependency auditing with a weaker check.

Acceptance: `pnpm install --frozen-lockfile` must work in a clean CI environment.

---

# 6. AUTHENTICATION, TENANCY AND SECURITY

Preserve Firebase Authentication. Centralize: authentication client integration; session management; authenticated API client; workspace context; permission checks; logout behavior; unauthorized handling; session expiry; token refresh.

Critical rules:

- The server determines the authenticated identity.
- Never trust browser-provided workspace_id.
- Never trust client-provided owner_id.
- Every related entity must be verified inside the authorized workspace.
- UI filtering is not authorization.
- Sensitive settings require appropriate permission.
- Secrets never enter browser bundles.
- Server-only imports must be enforced.
- Cross-app navigation must validate return URLs.
- No insecure cross-subdomain token handling.

Do not invent a new RBAC model without reviewing current authorization evidence and approved domain decisions. Document the current limitations and create tickets for missing enterprise authorization.

---

# 7. DATA OWNERSHIP AND CROSS-APP INTEGRATION

Use the existing central PostgreSQL database initially. Independent frontend deployments do not mean independent databases.

Rules:

1. One owner per aggregate.
2. Cross-app reads use explicit API contracts.
3. Cross-app writes use commands owned by the responsible domain.
4. No direct cross-domain table writes.
5. Preserve canonical IDs.
6. Preserve workspace scoping.
7. Preserve evidence provenance.
8. Preserve audit history.
9. Use durable events where required.
10. Use idempotency for event processing.

Document: domain ownership; API contracts; commands; queries; events; event consumers; failure behavior; retry policies; versioning; authorization; data retention.

Do not add new database tables until the domain model, lifecycle, authorization and migration have been reviewed. Use the database-specific project skills before any database change. No destructive migration without explicit approval.

---

# 8. CROSS-APP NAVIGATION AND BUSINESS JOURNEY

Implement a consistent cross-application navigation system. Users must be able to move between applications while preserving: authenticated identity; workspace context; relevant entity ID; return location; safe filters where appropriate; current business journey context.

Example: Idea → Research → Solution → Commercial Proposal → Opportunity → Delivery → Customer Success.

Do not force users to complete every stage. An existing business must be able to start directly in CRM, Research, Solution or another relevant application.

Each stage must support: independent entry; drafts; approval; rejection; return to previous stage; audit history; permission checks; explicit conversion/handoff.

---

# 9. DESIGN SYSTEM AND SHARED UI

Preserve the existing design system and improve its architecture.

Build reusable components for: Navigation; App Shell; Sidebar; Header; Breadcrumbs; Command Palette; Data Tables; Filters; Forms; Dialogs; Drawers; Tooltips; Toasts; Empty States; Loading States; Error States; Confirmations; Search; Pagination; Charts; Activity Timelines; Audit History.

Requirements: Arabic RTL; English LTR; responsive; keyboard accessible; WCAG-aware; reduced-motion support; consistent design tokens; consistent interaction behavior; no duplicated implementations across applications.

Do not introduce a new design system merely to replace existing working components. Inventory existing components before moving or consolidating them.

---

# 10. TESTING AND FEATURE PARITY

Build a migration parity suite. For every existing route and capability, record: existing behavior; new application; expected API calls; expected data; authorization; error states; accessibility; localization; E2E coverage.

Required checks include: TypeScript; ESLint; unit tests; component tests; API contract tests; PostgreSQL integration tests; tenant isolation tests; authentication tests; E2E tests; accessibility tests; SEO tests; build tests; dependency audit; package boundary checks.

Preserve existing tests. Do not delete failing tests to make migration pass. Do not mock critical security or persistence behavior in place of real integration coverage. Never claim a test passed unless it ran successfully on the exact code being reported. Every application must have production build validation.

---

# 11. INDEPENDENT DEPLOYMENTS

Each application must have an independent deployment configuration.

Suggested domains (proposed names, not existing deployments): ideas.aqarcode.com; research.aqarcode.com; solutions.aqarcode.com; commercial.aqarcode.com; crm.aqarcode.com; success.aqarcode.com; growth.aqarcode.com.

Preserve the central API.

Define: app-specific build commands; app-specific environment variables; shared package dependency handling; API base URL; authentication callbacks; CORS and cookie behavior; preview deployments; production deployments; health checks; smoke tests; rollback; deployment monitoring.

A change to a shared package must trigger the relevant application checks. Do not deploy every application unnecessarily when an isolated application has no dependency on the changed code.

## Docker

Do not add Docker just because it is common. Inspect the actual runtime and hosting requirements. If Docker provides real value, implement: multi-stage build; non-root runtime; minimal production image; health checks; proper signal handling; environment validation; secure dependency installation. Otherwise document why Vercel-native deployment is sufficient.

---

# 12. DEVOPS AND GITHUB AUTOMATION

Inspect all existing automation before changing it.

Preserve and improve: CI; E2E workflows; accessibility workflows; CodeQL; dependency automation; PR labeling; auto labeling; releases; tags; changelog; PR templates; issue templates; branch protection assumptions; deployment checks; database migration workflow; monitoring; backup and restore.

Use pnpm in all relevant workflows. Add path-based workflow execution where safe. Do not weaken security checks. Use least-privilege GitHub Actions permissions. Pin actions to reviewed versions or SHAs according to repository policy. Every deployment must have a rollback strategy.

---

# 13. PROJECT AGENT SKILLS: REQUIRED UPDATE

The project-local Agent Skills are mandatory engineering references. Read the existing skills before implementation.

Inspect and update materially affected skills, including: wayfinder; research; grilling; domain-modeling; frontend-design; frontend-product-flow-architect; react-best-practices; web-design-guidelines; arabic-ux-content; backend-api; security-review; tenant-boundaries; testing-quality; devops-vercel; git-workflow; issue-delivery; skill-maintenance.

Also load relevant database specialist skills whenever schema, SQL, migrations, database tests, performance or operations are affected.

For every updated skill: (1) update English SKILL.md; (2) update Arabic SKILL.ar.md; (3) preserve repository-specific evidence; (4) add Next.js guidance where relevant; (5) add pnpm workspace guidance where relevant; (6) add shared-package rules where relevant; (7) add independent deployment rules where relevant; (8) add testing and security requirements; (9) update routing in AGENTS.md; (10) update docs/agents/skills-catalog.md; (11) regenerate skills-index using the existing generator; (12) update docs/agents/skill-improvements.md with date, evidence and rationale.

Do not blindly replace unrelated skills. Do not create duplicate skills. Do not claim a skill is updated if only the index was changed.

All future agents must know: the repository is Next.js; the package manager is pnpm; the architecture is a seven-app monorepo; shared packages are mandatory; each app deploys independently; data ownership remains domain-based; feature parity is mandatory.

---

# 14. GITHUB ISSUES AND PR DELIVERY

The migration must be tracked through GitHub Issues and focused Pull Requests.

Existing Epic: Issue #200.
Existing initial tickets: #201 Feature inventory and app ownership; #202 pnpm migration; #203 Next.js foundation and shared packages; #204 Agent Skills update.

Before creating any new issue: search existing open and closed issues; search existing PRs; avoid duplicates; link the issue to Epic #200; use clear acceptance criteria; identify dependencies; identify affected applications and packages; identify tests and documentation.

Create separate implementation tickets for the seven apps and infrastructure work.

Every ticket must contain: business objective; technical scope; existing functionality to preserve; files/modules likely affected; dependencies; acceptance criteria; test requirements; security considerations; deployment considerations; documentation and skill updates.

## PR rules

One logical migration stage per PR whenever practical.

Every PR must include: linked issue; scope and motivation; architecture decisions; features preserved; features added; files changed; tests run; test results; screenshots where UI changes; security review; rollback plan; known limitations.

Do not merge automatically. Do not close an issue just because a PR was opened. Close tickets only after acceptance criteria and required checks are satisfied.

---

# 15. EXECUTION PHASES

## Phase 0 — Repository Discovery and No-Loss Baseline

Inspect the complete repository. Read AGENTS.md; package.json; existing lockfiles; existing frontend architecture documentation; existing route inventory; domain ownership matrix; API action catalogue; database documentation; testing documentation; deployment documentation; all relevant skills.

Produce: route inventory; feature inventory; service inventory; API inventory; integration inventory; component reuse inventory; app ownership matrix; existing behavior baseline; risk register.

Do not move source code before the inventory is complete.

## Phase 1 — pnpm Migration
Convert package-manager tooling. Verify the frozen lockfile and all existing scripts.

## Phase 2 — Next.js Foundation
Create the shared Next.js architecture and packages. Keep the legacy app running.

## Phase 3 — Venture Studio and Market Research
Extract existing Idea and Market Intelligence capabilities with parity.

## Phase 4 — Solution Studio and Commercial Hub
Establish domain models and contracts before implementing new capabilities.

## Phase 5 — CRM & Sales
Migrate existing CRM routes and behaviors.

## Phase 6 — Delivery & Success
Only implement after domain approval and gap verification.

## Phase 7 — Growth & Operations
Migrate marketing, communications, imports, jobs, reporting and operational surfaces.

## Phase 8 — Independent Deployments and CI/CD
Configure all app deployments, quality gates, environment isolation and rollback.

## Phase 9 — Final Reconciliation
Verify that every original route, component, workflow, API action, integration and test has a destination. Update all architecture documentation and project skills. Perform final security, accessibility, performance, localization and production-readiness reviews.

---

# 16. STOP CONDITIONS

Stop the affected implementation path and report the blocker if:

- Existing behavior cannot be established.
- A migration would destroy or rewrite production data.
- Domain ownership is ambiguous.
- Authorization is insufficient for a new data-sharing model.
- A provider integration cannot be safely preserved.
- A required secret or environment configuration is unavailable.
- Existing tests cannot establish baseline behavior.
- A proposed change would silently break external URLs.
- A new schema requires a decision that has not been approved.

Do not invent missing facts. Do not hide unresolved risks. Continue other independent, safe work where possible.

---

# 17. REQUIRED REPORT AFTER EVERY COMPLETED PHASE

After completing each phase, report:

1. Phase name and issue.
2. What was inspected.
3. What was implemented.
4. Existing features preserved.
5. Files and packages changed.
6. Architecture decisions.
7. Skills read and updated.
8. Documentation updated.
9. Tests actually executed.
10. Exact test results.
11. Security findings.
12. Remaining blockers.
13. New tickets opened.
14. PR URL.
15. Deployment status.
16. Next phase.

Provide a clear percentage based on completed acceptance criteria, not subjective estimates. Do not say "completed" when implementation exists but tests or deployment validation remain outstanding.

After reporting a completed phase, continue with the next safe phase. Do not wait for another user message unless a STOP CONDITION or explicit approval requirement is reached.

---

# FINAL MISSION

Transform this repository into a maintainable enterprise-grade Next.js + pnpm monorepo containing seven independently deployable Business Journey applications.

Preserve every existing capability. Preserve all data and integrations. Build shared packages correctly. Maintain a single source of truth for every business entity. Update the complete project documentation and agent skills. Create and maintain all necessary GitHub issues and PRs. Execute the work incrementally. Report each completed stage with evidence.

Never sacrifice functionality, security, maintainability or data integrity for migration speed.

Start with Phase 0. Inspect the actual repository before changing anything. Then execute the plan directly in this repository.

---

# State on 2026-12-27

What changed since the section below, which is kept as the record of 2026-12-24. The per-row evidence is in [execution-backlog.md](./execution-backlog.md).

- **Applications.** All seven have a live host (`packages/ui/src/shell/apps.ts`), each from its own Vercel project. The owner confirmed that shape on 2026-12-27 (D-017), which replaces D-009. [deployment/overview.md](../deployment/overview.md) describes what runs.
- **Database.** The ledger runs to 0055 and production has applied all of it (`db-migrations.yml` run 52046736098).
- **Phase 3.** Idea evaluation, history and attachments (0044), the evidence library, and the research cycle (0053) with its report are on `main`.
- **Phase 4.** The solution workspace, features, blueprint, versions and alternatives, the commercial catalogue and internal approval are on `main` (0045 to 0050). Proposal templates and the client's acceptance page followed (0055, D-016).
- **Phase 6.** Handover from a won opportunity, onboarding (0052) and project documents are on `main`.
- **Phase 7.** Workflows, outgoing messages and automatic work can be watched from `/workflows` and `/reports`.
- **Phase 9.** The [reconciliation](./migration/reconciliation.md) and the [post-migration review](../reports/post-migration-review.md) are written. The final readiness review waits for the deployed sites to carry the latest `main`.

---

# Current state and amendments (2026-12-24)

The plan above is the original, unchanged. Execution has moved some of it, so this section records where, as of `main` at `11e67319` (2026-12-24), with the owner's decisions of the same day at the end of it. Every line names the file or command that shows it; where a number could not be verified it says so rather than estimating.

- **Deployment topology.** D-009 (2026-12-22) supersedes section 11: one deployable application with the seven directories under `apps/` as ownership boundaries, not seven independent deployments. Source: `docs/decisions/decision-log.md` D-009. The switchover itself has not happened: `vercel.json` still builds the legacy `src/` with `dist` output. *Replaced by D-017 on 2026-12-27.*
- **Phase 1, pnpm: done.** `package.json` pins `pnpm@12.23.0` and CI installs with `pnpm install --frozen-lockfile` (`.github/workflows/ci.yml:98`).
- **Phase 2, Next.js foundation and shared packages: done, on `main`.** Next.js 16.5.3 in every app (`apps/crm-sales/package.json`), twelve packages under `packages/`, each with a README, a public `exports` map and the versioning policy in `docs/engineering/versioning.md` enforced by `scripts/check-package-contract.mjs`. The thirteenth package named in section 3, `packages/eslint-config`, is not built: `typescript-eslint` is absent from `pnpm-lock.yaml` and does not support the pinned `typescript@7.1.2`. Decision 3 below settles it.
- **Phase 3, Venture Studio and Market Research: extracted.** venture-studio has 4 `page.tsx` routes: `/`, `/ideas`, `/login`, `/reset-password`. market-research has 11: `/` (which redirects to `/competitors`), `/competitors`, `/competitors/[id]`, `/competitors/compare`, `/competitors/import`, `/competitors/insights`, `/competitors/intelligence`, `/competitors/overview`, `/competitors/settings`, `/login`, `/reset-password`. Source: `find apps/<app> -name page.tsx`.
- **Phase 4.** solution-studio now owns briefs, requirements, scope, feasibility and risks through migration 0040. Other planned solution capabilities remain to be assessed (`docs/architecture/domain-ownership-matrix.md`). commercial-hub has 5: `/`, `/websites`, `/websites/pricing`, `/proposals`, `/login`. The proposal lifecycle is no longer target state: `crm.commercial_proposals` (migration `0042`) and the six `commercial-proposal*` actions persist a quote, issue it under a reference, record the client decision and revise it. Source: `find apps/commercial-hub -name page.tsx`.
- **Phase 5, CRM & Sales.** crm-sales has 14 `page.tsx` routes: `/`, `/prospects`, `/companies`, `/companies/[id]`, `/contacts`, `/opportunities`, `/follow-ups`, `/activities`, `/login`, `/reset-password`, `/privacy-policy`, `/terms`, `/data-deletion`, `/data-deletion/confirmed`. It serves every CRM route the legacy app owns. Of the legacy `crmService` names that were absent when this section was first written, `quickAddCompany` now exists (`apps/crm-sales/app/quick-add.tsx`), `fetchNotifications` exists as `fetchWorkspaceReminders` (`apps/crm-sales/features/crm/crmService.ts`), `listAuditLogs` lives in `apps/growth-operations`, and `searchGlobalRecords` exists in no app: the shell's palette searches the shell's navigation only (`packages/ui/src/shell/ShellCommandPalette.tsx`). The five names still without a counterpart (`countContacts`, `listAllCompanies`, `queryCompanies`, `fetchNotifications` as a name, `searchGlobalRecords`) are documented one by one under decision 9.
- **Phase 6, Delivery & Success.** Migration `0041` creates `crm.delivery_projects`, `crm.delivery_milestones` and `crm.delivery_deliverables`, and `api/_lib/delivery.ts` serves them with unit, integration and SQL tests. The interface is not complete: project-level health (`health`), SLA (`sla_target_days`) and handover notes (`handover_notes`) are fields on the project, rendered in `apps/delivery-success/features/projects/ProjectsView.tsx`, with no history, no breach state and no handoff action. Account-level health, escalation, support cases, renewal and expansion are deferred as separate features (decisions 1 and 10).
- **Phase 7, Growth & Operations.** growth-operations has 12 `page.tsx` routes: `/`, `/assistant`, `/campaigns`, `/channels`, `/imports`, `/jobs`, `/matching`, `/reports`, `/settings`, `/social`, `/sign-in`, `/reset-password`. The earlier note that it had no sign-in route is out of date: `/sign-in` is its session gate, and the audit covers it (`A11Y_APP_ROUTES_GROWTH_OPERATIONS` in `.github/workflows/a11y-browser.yml`). Source: `find apps/growth-operations -name page.tsx`.
- **Phase 8, deployments: not started.** No application is deployed; `vercel.json` still builds the legacy `src/` to `dist`. What does run on every `main` commit is the Cloudflare mirror of the Worker (`.github/workflows/deploy-mirror-cloudflare.yml`, #401), which is a mirror and not a failover and which fails loudly when its token is missing. The live blocker for a Vercel deployment was the free-tier cap: "Resource is limited - try again in 24 hours (more than 100, code: api-deployments-free-per-day)" (Vercel bot comment on #354, 2026-12-23). Decision 2 below sets the shape of the switchover.
- **Skills.** The index holds 44 skills (`docs/agents/skills-index.json`) - 39 at `da4b366`, plus `ui-ux-pro-max` and `impeccable` from the design pass and `nextjs-app-router`, `authentication-and-sessions` and `documentation-standards` from the knowledge-domain pass on #204, logged in `docs/agents/skill-improvements.md`. `scripts/check-skill-references.mjs` checks four classes over both languages plus `AGENTS.md` and `docs/agents/*.md`: `pnpm` script names, `node scripts/*.mjs` files, `crm.<table>` names against `db/migrations`, and repository paths. The SQL-comment rule landed with #351 (`63af2ae`) and is written into the database-migrations skill by #355 (`f810487`).
- **Database.** The repository's ledger runs to `0043_proposal_vat_snapshot` (`db/migrations/`), and `docs/database/overview.md` lists every migration through 0043. What the production database has applied is not verifiable from the repository; `.github/workflows/db-schema-probe.yml` is a read-only count that needs the database credential to answer it.

## Owner decisions, 2026-12-24

Eleven decisions the owner gave on 2026-12-24. Where one contradicts the text above, the decision wins, and the row it changes is named in the table after them.

1. **Migration `0041` stays on `main`.** A migration is not deleted from the repository's history, especially before anyone knows whether it was applied. The documents say the table exists and its interface is not complete. Delivery projects, milestones and deliverables, plus project-level health and SLA, stay with 0041. Source: `db/migrations/0041_delivery_projects.sql`.
2. *Superseded by D-017 (2026-12-27): one Vercel project per application stays.* **One Next application in one Vercel project, keeping the client domain.** `apps/crm-sales` is the proposed project root. There is no switchover date until a preview check passes on three things: the API and the cron, the route matrix, and rollback. The seven subdomains suggested in section 11 are not needed. Source: D-009; `vercel.json` still builds the legacy `src/` to `dist`, so the switchover has not happened.
3. **TypeScript is pinned to a stable version the lint parser supports.** Not an experimental parser, and the shared lint package is not deleted. `package.json` declares `^7.0.2` and `pnpm-lock.yaml` resolves `typescript@7.1.2`; `typescript-eslint` is not in the lockfile at all, and `packages/eslint-config` does not exist. The pin is a code change with its own ticket, and the exact version is stated when the lockfile and the CI message agree. *Superseded by D-014 (2026-12-27): Oxlint lints the workspace on TypeScript 7, so nothing is pinned back.*
4. **Section 3 is amended to the real tree.** `api/` and `db/` keep their names; workflows stay in `.github/workflows` and scripts in `scripts/`. No `infrastructure/` directory is created to satisfy the diagram. A directory is added when it has an owner and a real use, and the `infrastructure/` deliverable leaves the plan.
5. **`/style` stays, as an internal reference.** It lives behind the session, for developers and design, under internal tools, and is not presented as a commercial feature. The legacy path stays link-compatible during the transition. Source: `src/App.tsx` still maps `style: '/style'`; no app route exists yet.
6. **Ideas use the sector taxonomy and the workspace owner.** `sector_id` is optional; the workspace is the owner. D-002 defers memberships and roles, so there are no team or multi-owner fields now. Source: `apps/venture-studio/features/ideas/ideaService.ts` carries `sectorId`; the owner is the session's workspace.
7. **Commercial keeps the approved schema.** `0042` creates `crm.commercial_proposals` and `0043` stores the tax line a proposal was issued under. Line items stay a JSONB snapshot in `quote`, not normalised into tables before there is a real need to query or edit them individually. A public acceptance link with a token is not enabled until expiry, revocation, guess prevention and the amount of client data exposed are defined. Source: `db/migrations/0042_commercial_proposals.sql`, `db/migrations/0043_proposal_vat_snapshot.sql`, `apps/commercial-hub/features/proposals/proposalService.ts`. **Those four are defined and the link is enabled since 2026-12-27 (D-016).**
8. **The research lifecycle is not approved as a migration.** The domain contract comes first: project, objective, question, hypothesis, evidence and conclusion, and how each relates to ideas, `crm.market_needs`, `crm.market_pains` and `crm.competitor_findings`. Whether a migration is needed is decided after that. No name or record that already exists is duplicated.
9. **The five leftover `crmService` names are documented one by one.** Each entry names the replacement, the consumers and the deletion condition, and only after an imports inventory. None is declared superseded by name alone. The five are `countContacts`, `listAllCompanies`, `queryCompanies`, `fetchNotifications` and `searchGlobalRecords`; `fetchNotifications` already has a replacement in `fetchWorkspaceReminders` (`apps/crm-sales/features/crm/crmService.ts`).
10. **Support, account-level health, escalation, renewal and expansion are deferred as separate features.** A column is not a capability, and nothing is marked complete because 0041 has a field for it.
11. **Solution Studio continues on `0040`.** `0040` holds the brief, requirements, risks and a status that includes approved; `/solutions` is a template catalogue. Alternatives, versions and reviews are defined after the accepted-proposal handoff is fixed, and only what is missing is added. No second schema.

## What the decisions change in the criteria

| Criterion | Change | Source |
|---|---|---|
| Section 3 `infrastructure/` (ci, deployment, monitoring, docker, scripts) | leaves the plan | decision 4 |
| Section 11 "Each application must have an independent deployment configuration" | kept after all: D-017 (2026-12-27) approves one project per application and replaces D-009 and decision 2 | D-017 |
| Section 11 Docker | leaves the plan: no runtime needs it, and `docs/deployment/overview.md` records why | decision 4 |
| Section 3 "versioning strategy" | leaves the plan: answered and enforced by `docs/engineering/versioning.md` and `scripts/check-package-contract.mjs` | done |
| Section 3 the thirteen named packages, as a criterion | leaves the plan. Section 3 now lists the twelve packages that exist; `packages/eslint-config` is not counted as a missing one, because a package that cannot load on the current toolchain is not an unmet criterion, it is an unbuilt one. It returns as its own row when the TypeScript pin lands (decision 3), with an owner and a real use | decision 3 |
| Phase 4 "Packages" (commercial) | leaves the plan: tiers plus add-ons are the package | decision 7 |
| Phase 4 "Proposal Items" | met as the JSONB snapshot in `quote`, not as a table | decision 7 |
| Phase 5 "CRM Imports where ownership requires them" | kept, and its condition is answered in code: imports are Growth & Operations' (`apps/growth-operations/app/(app)/imports`) | kept |
| Phase 6 "Sales Handover", "SLA Management", "Customer Health" | kept as project-level, on 0041's `handover_notes`, `sla_target_days` and `health` fields, rendered in `apps/delivery-success/features/projects/ProjectsView.tsx`; the account-level parts are deferred | decisions 1 and 10 |
| Phase 6 "Support Cases", "Renewal", "Expansion" | leave the plan, deferred as separate features | decision 10 |
| Phase 9 "every component has a destination" | leaves the plan: a component inventory is not a gate; the route reconciliation carries it | decision-adjacent correction |
| Phase 3 and Phase 4 "Hypotheses" | kept twice and stated: the idea owns the initial hypothesis, research owns its test and its result | decision 8 |
| Phase 8 quality gates and the Phase 9 reviews | unchanged in count; a documented gap becomes a fix ticket and a test, never an empty test | owner's framing |

Nine rows leave the plan, so the criteria set is 164, not 173. Everything else keeps its row, and the lint package comes back as one when it can be built.

## The measurement, before and after the decisions

Measured against the tree at `7af98bc`, the last commit before these decisions, row by row rather than by subtracting from an earlier total.

- Against the original 173 criteria, with the decisions applied but no rows removed: **104 met, 32 partly met, 37 not met: 69.4%**. Met only, with no half credit: 60.1%.
- Against the amended 164: **102 met, 29 partly met, 33 not met: 71.0%**. Met only: 62.2%.

| Phase | Criteria | Met | Partly | Not met | % |
|---|---|---|---|---|---|
| 0 Discovery and no-loss baseline | 9 | 7 | 1 | 1 | 83% |
| 1 pnpm migration | 17 | 16 | 1 | 0 | 97% |
| 2 Next.js foundation | 11 | 10 | 1 | 0 | 95% |
| 3 Venture Studio and Market Research | 31 | 17 | 2 | 12 | 58% |
| 4 Solution Studio and Commercial Hub | 27 | 14 | 6 | 7 | 63% |
| 5 CRM & Sales | 18 | 16 | 1 | 1 | 92% |
| 6 Delivery & Success | 9 | 4 | 3 | 2 | 61% |
| 7 Growth & Operations | 18 | 15 | 1 | 2 | 86% |
| 8 Deployments and CI/CD | 12 | 1 | 5 | 6 | 29% |
| 9 Final reconciliation | 12 | 2 | 8 | 2 | 50% |
| **Total** | **164** | **102** | **29** | **33** | **71%** |

The difference between 69.4% and 71.0% is the denominator, not progress. The nine rows that left were two met, three partly met and four not met, so removing them raises the percentage without changing a line of work. Quote 69.4% when comparing against the earlier 62.1% and 63.9%, and 71.0% only when comparing against this amended plan. The lint package is the one row that is expected back: when the TypeScript pin lands, `packages/eslint-config` becomes a criterion again and the denominator goes to 165.

The reviews the plan asks for at the end (security, accessibility, performance, localization) are not code changes by definition: where one finds a gap, the gap becomes a ticket and a test, and the row stays open until that test exists. No test is added to a count.
