# Documentation

What is true now, or still open. Finished reports and replaced documents are removed, and Git keeps them. A few files are generated; they are marked, and the command that writes each is at its top.

## Start here

| Question | Document |
| --- | --- |
| How do I set up, test and open a pull request? | [CONTRIBUTING.md](../CONTRIBUTING.md) |
| How do the parts fit together? | [architecture/overview.md](architecture/overview.md) |
| What is planned, and what is left? | [general-plan.md](architecture/general-plan.md), [execution-backlog.md](architecture/execution-backlog.md) |
| What was decided, and why? | [decision-log.md](decisions/decision-log.md) |
| What runs where, and how do I roll back? | [deployment/overview.md](deployment/overview.md) |
| Which rules does an agent follow? | [AGENTS.md](../AGENTS.md) |

## Architecture

- [Domain ownership matrix](architecture/domain-ownership-matrix.md): which application owns which concept
- [Workflows and diagrams](architecture/workflows-catalog-and-diagrams.md)
- [Target-state logical ERD](architecture/target-state-logical-erd.md): proposed entities, apart from existing ones
- [Conflict and duplication register](architecture/conflict-duplication-register.md): known duplicate logic, still open
- [Universal platform evolution plan](roadmap/universal-platform-evolution-plan.md): a proposal, not current behaviour

### API

- [Contract](architecture/api-contract.md) (generated) and its [conventions](architecture/api-contract-conventions.md)
- [Action catalogue and authorization](architecture/api-action-catalogue-and-authorization.md)
- [Service boundaries](architecture/api-boundaries.md)

### Moving off the legacy application

- [Reconciliation](architecture/migration/reconciliation.md): where each workflow and test went, and the steps to remove `src/`
- [Cutover plan](migration/cutover-plan.md) and [risk register](migration/risk-register.md)
- [Route acceptance matrix](architecture/migration/acceptance-matrix.md), [feature inventory](architecture/migration/feature-inventory.md), [domain dependencies](architecture/migration/domain-dependencies.md), [integrations](architecture/migration/integration-inventory.md)
- Maps of the legacy screens, removed together with `src/`: [dependencies](architecture/frontend-to-backend-dependency-map.md), [journey baseline](architecture/frontend-business-journey-baseline.md), [journey map](architecture/frontend-business-journey-map.md), [navigation](architecture/frontend-navigation-architecture.md), [screen responsibilities](architecture/frontend-screen-responsibility-matrix.md), [screen consolidation](architecture/frontend-screen-consolidation-register.md), [component reuse](architecture/frontend-component-reuse-inventory.md), [interaction states](architecture/frontend-interaction-state-matrix.md), [presentation decisions](architecture/ui-presentation-decision-matrix.md)

## Domains and features

- [Context map](domain/context-map.md), [entity registry](domain/canonical-entity-registry.md), [business rules](domain/business-rules-catalogue.md), [events](domain/domain-event-catalogue.md), [requirements traceability](domain/requirements-traceability.md)
- Sales: [lead-to-customer lifecycle](domain/sales-customer-lifecycle.md), [commercial proposals](domain/commercial-proposal.md), [website pricing](domain/website-pricing.md), [website delivery kit](domain/website-delivery-kit.md)
- Research and ideas: [competitor intelligence](domain/competitor-intelligence.md), [ideas](domain/idea-aggregate.md)
- Operations: [workflow engine](domain/workflow-engine.md), [AI assistant](modules/ai-assistant.md), [channel sync](modules/channel-sync.md), [chatbot](modules/chatbot-service.md), [social media](modules/social-media-service.md)

## Database

- [Overview](database/overview.md): access and the 57 paired migrations (`0000` to `0056`)
- [Architecture map](database/architecture-map.md): who writes what, and the rules of the write path
- [Schema inventory](database/schema-inventory.md) (generated): every table with its keys and indexes
- [Ownership and integrity map](database/relational-ownership-and-integrity-map.md)
- [Migration and compatibility strategy](architecture/migration-compatibility-strategy.md)
- [Backup and restore](database/backup-restore.md), [worked failures](database/worked-failures.md)

## Security

- [Overview](security/overview.md) and the [reporting policy](../SECURITY.md)
- [Authorization per action](security/action-level-authorization-matrix.md), [endpoints outside the database API](security/non-db-api-endpoints-and-trust-boundaries.md)
- [Referential integrity audit](security/backend-referential-integrity-audit.md), [historical data audit](security/historical-data-integrity-audit.md)
- [Generic writes](security/generic-write-relationship-integrity.md), [generic deletes](security/generic-delete-lifecycle-policy.md)
- [Social sign-in and publishing](security/social-oauth-and-publishing-reliability-review.md), [publishing claim](security/social-publishing-atomic-claim.md)
- [Personal data and retention](security/data-lifecycle-register.md)

## Running it

- Local: [the rig](development/dev-rig.md), [browser journeys](development/e2e.md) and [the harness for the applications](../e2e/next/README.md)
- CI: [concurrency](development/ci-concurrency.md), [gates that look green](engineering/gates-that-look-green.md)
- Hosting: [Cloudflare Workers](deployment/cloudflare-workers.md), [the fallback deployment](deployment/deploy-fallback.md), [chatbot staging](deployment/chatbot-staging-runbook.md)
- Health: [observability](deployment/observability.md), [performance budgets](engineering/performance-budgets.md), [capacity model](engineering/capacity-model.md), [load testing](engineering/load-testing.md)

## Interface and quality

- [Spacing](engineering/spacing.md), [motion](engineering/motion-system.md), [layout and grid](engineering/layout-grid-responsive-consistency.md)
- [Accessibility statement](../ACCESSIBILITY.md), [latest audit](a11y/a11y-audit.md) (generated), [technical SEO](seo/technical-seo-audit.md)
- [Post-migration review](reports/post-migration-review.md), [open defects](reports/open-defects.md), [loading performance](reports/performance-lcp-remediation.md)

## Working on the repository

- [Code review checklist](contributing/code-review-checklist.md), [versions and releases](engineering/versioning.md), [v2.0.0 notes](releases/v2.0.0.md)
- Agents: [skills catalog](agents/skills-catalog.md), [skills index](agents/skills-index.md) (generated), [improvement log](agents/skill-improvements.md), [domain terms](agents/domain.md), [issue tracker](agents/issue-tracker.md), [labels](agents/pr-labels.md)

## Keeping it clean

One document per subject, listed here. Change the document in the pull request that makes it false. When a document is finished or replaced, delete it, move what is still open to the backlog, and repair the links. `pnpm run check:docs` fails on a broken link, an empty file, and a document under `docs/` that this page does not list.
