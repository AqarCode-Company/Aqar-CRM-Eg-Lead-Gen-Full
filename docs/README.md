# Documentation Index

The repository's documentation, grouped by subject rather than by folder, because several subjects
span two folders (the design system lives in `engineering/` and `migration/`). Every link carries the
folder it lives in. The tables at the top name the documents most changes touch; the lists after them
cover every Markdown file under `docs/`, so nothing is reachable only by browsing the tree.

`pnpm run check:docs` keeps this honest in one direction: every relative link here has to resolve. A new
document gets a line in the list below it belongs to, and a document that is superseded is marked as
historical rather than deleted.

## Start here

| Area | Document | What it answers |
|---|---|---|

| **Contributing** | [CONTRIBUTING.md](../CONTRIBUTING.md) | Setup, commands, migration rules, tenant invariants, what a pull request carries |
| **Accessibility** | [ACCESSIBILITY.md](../ACCESSIBILITY.md) | What is checked, what a change has to keep, how to report a barrier |
| **Security policy** | [SECURITY.md](../SECURITY.md) | Scope, how to report a vulnerability privately, what happens next |
| **Agents** | [AGENTS.md](../AGENTS.md) | The invariants and the skill routing every change follows |
| **Architecture** | [architecture/overview.md](architecture/overview.md) | The client, the Express and Vercel adapters, the shared handlers, PostgreSQL |
| **Database** | [database/overview.md](database/overview.md) | PostgreSQL/Neon setup, 55 paired migrations (`0000` to `0054`), isolation |
| **Database map** | [database/documentation-register.md](database/documentation-register.md) | Which database document is canonical, and which is historical |
| **Security** | [security/overview.md](security/overview.md) | Auth, workspace isolation, rate limiting, secret handling |
| **Development** | [development/setup.md](development/setup.md) | Prerequisites, installation, the dev server, verification commands |
| **Deployment** | [deployment/overview.md](deployment/overview.md) | Runtime adapters, CI workflows, health checks |
| **API** | [api-contract-conventions.md](./architecture/api-contract-conventions.md) | Envelope, errors, pagination, concurrency, rate limits, versioning |

## Roadmap and phase evidence

| Document | Purpose |
|---|---|
| [roadmap/universal-platform-evolution-plan.md](roadmap/universal-platform-evolution-plan.md) | The universal-platform target direction |
| [roadmap/implementation-backlog.md](roadmap/implementation-backlog.md) | The ordered implementation backlog and Gate 0 items |
| [reports/phase-0-acceptance-report.md](reports/phase-0-acceptance-report.md) | Dated Phase 0 evidence, fixes, findings and blockers |
| [migration/bun-to-pnpm-sweep.md](migration/bun-to-pnpm-sweep.md) | Every Bun reference classified, and what it becomes under pnpm |
| [migration/nextjs-foundation.md](migration/nextjs-foundation.md) | Next.js foundation, shared packages and boundary rules |
| [migration/app-shell-audit.md](migration/app-shell-audit.md) | The header, sidebar, footer and shared components: what the legacy app had, and where each one lives now |
| [domain/canonical-entity-registry.md](domain/canonical-entity-registry.md) | One owner and tenant scope per persisted concept (80 tables) |
| [domain/context-map.md](domain/context-map.md) | Bounded contexts, their relationships and ownership rules |
| [domain/business-rules-catalogue.md](domain/business-rules-catalogue.md) | Enforced invariants, their enforcement layer, and open rules |
| [domain/domain-event-catalogue.md](domain/domain-event-catalogue.md) | State machines, business facts and proposed event contracts |
| [domain/requirements-traceability.md](domain/requirements-traceability.md) | Each target capability traced to implementation evidence and status |
| [domain/sales-customer-lifecycle.md](domain/sales-customer-lifecycle.md) | Lead-to-customer lifecycle on existing entities, gaps and ownership |
| [domain/idea-aggregate.md](domain/idea-aggregate.md) | Idea ownership, fields, lifecycle, API, migration plan and acceptance criteria |
| [domain/workflow-engine.md](domain/workflow-engine.md) | Versioned workflow definitions, runtime invariants, API and migration sequence |
| [architecture/migration/feature-inventory.md](architecture/migration/feature-inventory.md) | Current features mapped to one of seven business apps or shared Platform |
| [architecture/migration/domain-dependencies.md](architecture/migration/domain-dependencies.md) | Domain ownership, integrations, and cross-app contracts |
| [architecture/migration/migration-roadmap.md](architecture/migration/migration-roadmap.md) | Migration phases, gates, and rollback requirements |
| [architecture/migration/acceptance-matrix.md](architecture/migration/acceptance-matrix.md) | Route-by-route parity evidence required before cutover |
| [decisions/decision-log.md](decisions/decision-log.md) | Approved and proposed decisions with evidence |


## API and contracts


| Document | What it is |
|---|---|
| [api-contract.md](./architecture/api-contract.md) | The generated surface: every action, its inputs and its statuses. Regenerate with `pnpm run contract:api` |
| [api-contract-conventions.md](./architecture/api-contract-conventions.md) | The conventions the generator does not derive from code |
| [architecture/api-action-catalogue-and-authorization.md](architecture/api-action-catalogue-and-authorization.md) | Action-to-authorization map |
| [architecture/api-boundaries.md](architecture/api-boundaries.md) | Service boundaries and what remains unaudited |

## Testing and quality

| Document | What it covers |
|---|---|
| [e2e.md](./development/e2e.md) | The one end-to-end journey (`e2e/journey.mjs`) and why it reads the row back from PostgreSQL |
| [a11y-audit.md](./a11y/a11y-audit.md) | The latest accessibility and responsive audit. Generated by `pnpm run audit:a11y` |
| [dev-rig.md](./development/dev-rig.md) | The disposable local rig: database, auth emulator, seeded workspace, app |
| [open-defects.md](./reports/open-defects.md) | The defect list, each entry with its symptom, root cause and the commit that fixed it |
| [engineering/layout-audit-matrix.md](engineering/layout-audit-matrix.md) | Layout audit for PR #93 |
| [engineering/layout-grid-responsive-consistency.md](engineering/layout-grid-responsive-consistency.md) | Repository-wide layout, grid, spacing and responsive consistency |

## Design system and UI

| Document | What it covers |
|---|---|
| [spacing.md](./engineering/spacing.md) | The spacing scale and the primitives that apply it |
| [motion-system.md](./engineering/motion-system.md) | Motion tokens, durations and reduced-motion behaviour |
| [versioning.md](./engineering/versioning.md) | How the workspace packages are versioned and consumed, how the repository is released, and the guard |
| [releases/v2.0.0.md](./releases/v2.0.0.md) | Release notes for v2.0.0 |
| [design-migration.md](./migration/design-migration.md) | The design system migration, component by component |
| [design-migration-final-report.md](./migration/design-migration-final-report.md) | What the migration delivered and what it did not |

## Product modules

| Module | Documents |
|---|---|
| **AI assistant** | [ai-assistant.md](modules/ai-assistant.md) |
| **Channel sync** | [channel-sync.md](modules/channel-sync.md) |
| **Chatbot** | [chatbot-service.md](modules/chatbot-service.md), [chatbot-staging-runbook.md](./deployment/chatbot-staging-runbook.md) |
| **Social media** | [social-media-service.md](modules/social-media-service.md) |
| **Website delivery** | [website-delivery-kit.md](./domain/website-delivery-kit.md), [website-pricing.md](./domain/website-pricing.md) |
| **Competitor intelligence** | [competitor-intelligence.md](./domain/competitor-intelligence.md), [competitor-acceptance.md](./reports/competitor-acceptance.md), [competitor-brief-audit.md](./reports/competitor-brief-audit.md), [competitor-pre-implementation-audit.md](./reports/competitor-pre-implementation-audit.md), [competitor-final-report.md](./reports/competitor-final-report.md) |
| **Observability** | [observability.md](./deployment/observability.md) |
| **Performance** | [performance-lcp-remediation.md](./reports/performance-lcp-remediation.md) |
| **SEO** | [seo/technical-seo-audit.md](seo/technical-seo-audit.md) |
| **Backup and restore** | [backup-restore.md](./database/backup-restore.md) |

## Agent guidance (`docs/agents/`)

- [Aqar CRM Agent Skills](agents/skills-catalog.md): the hand-written table the generated index is built from
- [Generated skills index](agents/skills-index.md): written by `scripts/generate-skills-index.mjs`; do not edit by hand
- [Issue Tracker: GitHub Issues](agents/issue-tracker.md)
- [Label taxonomy](agents/pr-labels.md): the names themselves live in [`.github/labels.json`](../.github/labels.json)
- [Domain Docs](agents/domain.md)
- [Project-local agent skills](agents/matt-pocock-skills-setup.md)
- [Skill Improvement Log](agents/skill-improvements.md)
- [DevOps automation inventory](agents/devops-automation-status.md)
- [Principal DevOps / Platform Engineering Task](agents/prompts/devops-automation-platform-audit.md): the prompt that produced that inventory

## Architecture (`docs/architecture/`)

- [Architecture Overview](architecture/overview.md)
- [Current-State Architecture Assessment](architecture/current-state-assessment.md): a dated Phase 0 baseline, not a claim about today
- [Architecture Gap Analysis](architecture/architecture-gap-analysis.md)
- [General plan](architecture/general-plan.md) and its [execution backlog](architecture/execution-backlog.md): what was asked, and the state of each row
- [Migration reconciliation](architecture/migration/reconciliation.md): where each legacy workflow, integration and test went
- [Conflict & Duplication Register](architecture/conflict-duplication-register.md)
- [Domain Ownership Matrix](architecture/domain-ownership-matrix.md)
- [API and Service Boundaries](architecture/api-boundaries.md)
- [API Action Catalogue and Authorization Boundaries](architecture/api-action-catalogue-and-authorization.md)
- [Target-State Logical ERD](architecture/target-state-logical-erd.md)
- [Repository Workflow Catalogue & End-to-End Diagrams](architecture/workflows-catalog-and-diagrams.md)
- [Migration and Compatibility Strategy](architecture/migration-compatibility-strategy.md)
- [Frontend-to-Backend Dependency Map](architecture/frontend-to-backend-dependency-map.md)
- [Frontend Business-Journey Baseline](architecture/frontend-business-journey-baseline.md)
- [Frontend Business Journey Map](architecture/frontend-business-journey-map.md)
- [Frontend Navigation Architecture](architecture/frontend-navigation-architecture.md)
- [Frontend Screen Responsibility Matrix](architecture/frontend-screen-responsibility-matrix.md)
- [Screen Consolidation Register](architecture/frontend-screen-consolidation-register.md)
- [Frontend Component Reuse Inventory](architecture/frontend-component-reuse-inventory.md)
- [Frontend Interaction and State Matrix](architecture/frontend-interaction-state-matrix.md)
- [UI Presentation Decision Matrix](architecture/ui-presentation-decision-matrix.md)

## Database programme (`docs/database/`)

- [Database Overview](database/overview.md)
- [Database Documentation Register](database/documentation-register.md): read this before trusting any other database document
- [Database Architecture Map (Verified)](database/architecture-map.md)
- [Schema Inventory (Generated From a Replay)](database/schema-inventory.md): the canonical table inventory
- [Relational Ownership and Integrity Map](database/relational-ownership-and-integrity-map.md)
- [Database Discovery: Verified Technology Profile and File Inventory](database/discovery.md)
- [Database Migration Inventory (DDL Object-Level)](database/migration-object-inventory.md): historical; the schema inventory supersedes it
- [Database Documentation Consolidation](database/consolidation-report.md)
- [Independent Review of the Database Skills System](database/independent-review.md)
- [Database Skills: Existing Inventory and Capability Matrix](database/skills-coverage.md)
- [Database Skills: Coverage Decisions and Improvement Plan](database/skill-plan.md)
- [Database Skills: Validation and Agent Integration](database/skill-validation.md)
- [Database Engineering Skills Programme: Progress Report](database/progress-report.md)

## Security (`docs/security/`)

- [Security Overview](security/overview.md)
- [Post-migration review](reports/post-migration-review.md): security, accessibility, loading and language in the seven applications
- [Action-Level Authentication and Workspace Authorization Matrix](security/action-level-authorization-matrix.md)
- [Backend Referential Integrity and Authorization Audit](security/backend-referential-integrity-audit.md)
- [Non-DB API Endpoint Inventory and Trust Boundaries](security/non-db-api-endpoints-and-trust-boundaries.md)
- [Generic write relationship integrity (BE-05)](security/generic-write-relationship-integrity.md)
- [Historical Data Integrity Audit (BE-06)](security/historical-data-integrity-audit.md)
- [Generic delete lifecycle policy (BE-08)](security/generic-delete-lifecycle-policy.md)
- [Generic write tenant-boundary remediation](security/backend-tenant-write-remediation.md)
- [Campaign target tenant-boundary remediation](security/campaign-target-tenant-remediation.md)
- [Social OAuth and Publishing Reliability Review](security/social-oauth-and-publishing-reliability-review.md)
- [Social Publishing: Atomic Claim Protocol](security/social-publishing-atomic-claim.md)

## Roadmap (`docs/roadmap/`)

- [Universal Platform Implementation Backlog](roadmap/implementation-backlog.md)
- [Universal Business Platform Evolution Plan](roadmap/universal-platform-evolution-plan.md): a proposed target state, not current behaviour
- [Workflow Engine Phase 2 Implementation Contract](architecture/workflow-engine-phase-2-implementation.md): ownership, persistence, runtime rules, API boundaries and acceptance evidence
- [Phase 2 tracking issue #185](https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/issues/185)

## Historical notes

- [docs/pr/](pr/): archived pull request bodies and issue closing comments for issues 12, 17, 19, 20 and 21
- [Firestore Security Specification (Phase 0)](archive/firestore-security-spec-phase-0.md): the pre-PostgreSQL rules specification, kept for history
- [AI Agent Execution Prompt: Universal Platform Audit & Foundation](agent-prompts/universal-platform-audit-and-foundation.md): the prompt that produced the Phase 0 architecture evidence

## Keeping this index current

- `pnpm run check:docs` fails on an empty Markdown file and on a relative link that does not resolve. It
  does not know whether a document is still true, which is why the register in
  [database/documentation-register.md](database/documentation-register.md) and the status line at the
  top of most documents matter.
- Add a document to the list it belongs to in the same pull request that adds the file.
- When a document is superseded, mark it historical and point at the replacement. Do not delete it to
  make a count go down.
