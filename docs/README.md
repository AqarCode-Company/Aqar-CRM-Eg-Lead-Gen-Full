# Documentation

What is true now, or still open. Finished reports and replaced documents are removed, and Git keeps them. A few files are generated; they are marked, and the command that writes each is at its top.

## Start here

| Question | Document |
| --- | --- |
| How do I set up, test and open a pull request? | [CONTRIBUTING.md](../.github/CONTRIBUTING.md) |
| How do the parts fit together? | [architecture/overview.md](architecture/overview.md) |
| What is planned, and what is left? | [general-plan.md](architecture/general-plan.md), [execution-backlog.md](architecture/execution-backlog.md) |
| What was decided, and why? | [decision-log.md](decisions/decision-log.md) |
| What runs where, and how do I roll back? | [deployment/overview.md](deployment/overview.md) |
| Which rules does an agent follow? | [AGENTS.md](../AGENTS.md) |

## Architecture

- [Pull request review routing](architecture/pr-review-routing.md): role assignments and workflow behavior

- [Commercial platform delivery tracker](architecture/commercial-platform-delivery-tracker.md): phased scope, ownership and evidence

- [Domain ownership matrix](architecture/domain-ownership-matrix.md): which application owns which concept · [solution-studio page integrations](architecture/page-integration-audit/solution-studio.md)
- [Workflows and diagrams](architecture/workflows-catalog-and-diagrams.md)
- [Target-state logical ERD](architecture/target-state-logical-erd.md): proposed entities, apart from existing ones
- [Conflict and duplication register](architecture/conflict-duplication-register.md): known duplicate logic, still open
- [Universal platform evolution plan](roadmap/universal-platform-evolution-plan.md): a proposal, not current behaviour
- [Next.js migration roadmap](architecture/migration/migration-roadmap.md): the sequence and gates for the seven-app migration
- [Cutover plan](migration/cutover-plan.md): historical cutover and current verification guidance

### API

- [Contract](architecture/api-contract.md) (generated) and its [conventions](architecture/api-contract-conventions.md)
- [Action catalogue and authorization](architecture/api-action-catalogue-and-authorization.md)
- [Service boundaries](architecture/api-boundaries.md)

### Integrations and risks

- [Integration inventory](architecture/integration-inventory.md): every provider, its owner and its callback route · [market-research page integrations](architecture/page-integration-audit/market-research.md)
- [Risk register](migration/risk-register.md)

## Domains and features

- [Context map](domain/context-map.md), [entity registry](domain/canonical-entity-registry.md), [business rules](domain/business-rules-catalogue.md), [events](domain/domain-event-catalogue.md), [requirements traceability](domain/requirements-traceability.md)
- Sales: [lead-to-customer lifecycle](domain/sales-customer-lifecycle.md), [commercial proposals](domain/commercial-proposal.md), [website pricing](domain/website-pricing.md), [website delivery kit](domain/website-delivery-kit.md) · [commercial-hub page integrations](architecture/page-integration-audit/commercial-hub.md)
- Delivery: [expansion opportunities](domain/delivery-expansion.md)
- CRM discovery: [company business profiles](domain/company-business-profile.md) · [crm-sales page integrations](architecture/page-integration-audit/crm-sales.md)
- Vertical guidance: [Hospitality](domain/hospitality-vertical.md)
- Research and ideas: [competitor intelligence](domain/competitor-intelligence.md), [ideas](domain/idea-aggregate.md) · [venture-studio page integrations](architecture/page-integration-audit/venture-studio.md)
- Reporting: [market performance](domain/market-performance.md)
- Operations: [workflow engine](domain/workflow-engine.md), [AI assistant](modules/ai-assistant.md), [channel sync](modules/channel-sync.md), [chatbot](modules/chatbot-service.md), [social media](modules/social-media-service.md) · [Gharbia lead data governance](operations/gharbia-data-governance.md)

## Database

- [Overview](database/overview.md): access and the 85 paired migrations (`0000` to `0084`)
- [Architecture map](database/architecture-map.md): who writes what, and the rules of the write path
- [Schema inventory](database/schema-inventory.md) (generated): every table with its keys and indexes
- [Ownership and integrity map](database/relational-ownership-and-integrity-map.md) · [delivery-success page integrations](architecture/page-integration-audit/delivery-success.md)
- [Migration and compatibility strategy](architecture/migration-compatibility-strategy.md)
- [Backup and restore](database/backup-restore.md), [worked failures](database/worked-failures.md)

## Security

- [Overview](security/overview.md) and the [reporting policy](../.github/SECURITY.md)
- [Authorization per action](security/action-level-authorization-matrix.md), [endpoints outside the database API](security/non-db-api-endpoints-and-trust-boundaries.md)
- [Referential integrity audit](security/backend-referential-integrity-audit.md), [historical data audit](security/historical-data-integrity-audit.md)
- [Generic writes](security/generic-write-relationship-integrity.md), [generic deletes](security/generic-delete-lifecycle-policy.md)
- [Social sign-in and publishing](security/social-oauth-and-publishing-reliability-review.md), [publishing claim](security/social-publishing-atomic-claim.md)
- [Personal data and retention](security/data-lifecycle-register.md)

## Running it

- Local: [the rig](development/dev-rig.md), [browser journeys](development/e2e.md) and [the harness for the applications](../e2e/next/README.md)
- CI: [concurrency](development/ci-concurrency.md), [gates that look green](engineering/gates-that-look-green.md)
- Hosting: [Cloudflare Workers](deployment/cloudflare-workers.md), [chatbot staging](deployment/chatbot-staging-runbook.md)
- Health: [observability](deployment/observability.md), [performance budgets](engineering/performance-budgets.md), [capacity model](engineering/capacity-model.md), [load testing](engineering/load-testing.md) · [growth-operations page integrations](architecture/page-integration-audit/growth-operations.md)

## Interface and quality

- [Spacing](engineering/spacing.md), [motion](engineering/motion-system.md)
- [Accessibility statement](a11y/statement.md), [latest audit](a11y/a11y-audit.md) (generated), [technical SEO](seo/technical-seo-audit.md)
- [Post-migration review](reports/post-migration-review.md), [app shell audit](reports/app-shell-audit.md), [open defects](reports/open-defects.md)

## Working on the repository

- [Code review checklist](contributing/code-review-checklist.md), [versions and releases](engineering/versioning.md), [changelog](../CHANGELOG.md), [v2.0.1 notes](releases/v2.0.1.md), [v2.0.0 notes](releases/v2.0.0.md)
- Agents: [UI skill routing](agents/ui-skill-routing.md), [skills catalog](agents/skills-catalog.md), [skills index](agents/skills-index.md) (generated), [improvement log](agents/skill-improvements.md), [domain terms](agents/domain.md), [issue tracker](agents/issue-tracker.md), [labels](agents/pr-labels.md)

## Keeping it clean

One document per subject, listed here. Change the document in the pull request that makes it false. When a document is finished or replaced, delete it, move what is still open to the backlog, and repair the links. `pnpm run check:docs` fails on a broken link, an empty file, and a document under `docs/` that this page does not list.
# Research and solution data flow

[Research-to-solution provenance](architecture/research-solution-data-flow.md) describes the shared
relationship and its application and database boundaries.
