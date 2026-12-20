# Documentation Index

Welcome to the **AqarCode CRM** documentation hub. This index maps every authoritative document in the repository.

## Core Engineering Documentation

| Area | Document | Purpose |
|---|---|---|
| **Architecture** | [architecture/overview.md](architecture/overview.md) | System architecture, frontend/backend boundaries, Express & Vercel adapters |
| **Architecture** | [architecture/frontend-business-journey-baseline.md](architecture/frontend-business-journey-baseline.md) | Phase 0 frontend route, feature, and domain crosswalk for journey-based design |
| **Development** | [development/setup.md](development/setup.md) | Prerequisites, installation, local dev server, and troubleshooting |
| **Database** | [database/overview.md](database/overview.md) | PostgreSQL/Neon setup, 33 versioned migrations (`0000`–`0032`), and isolation |
| **Database** | [backup-restore.md](backup-restore.md) | Backup and restore procedures and drill verification |
| **Security** | [security/overview.md](security/overview.md) | Auth flow, workspace isolation, rate limiting, and secret management |
| **Security** | [security/action-level-authorization-matrix.md](security/action-level-authorization-matrix.md) | Per-action authorization requirements |
| **Security** | [security/backend-referential-integrity-audit.md](security/backend-referential-integrity-audit.md) | Cross-workspace relationship integrity findings |
| **Deployment** | [deployment/overview.md](deployment/overview.md) | Express vs Vercel deployment, CI/CD workflows, and health checks |
| **Observability** | [observability.md](observability.md) | Structured logs, metrics, and alert checks |

## Roadmap & Phase Evidence

| Document | Purpose |
|---|---|
| [roadmap/universal-platform-evolution-plan.md](roadmap/universal-platform-evolution-plan.md) | Proposed universal-platform target direction |
| [roadmap/implementation-backlog.md](roadmap/implementation-backlog.md) | Ordered implementation backlog and Gate 0 items |
| [architecture/current-state-assessment.md](architecture/current-state-assessment.md) | Verified current-state baseline |
| [architecture/architecture-gap-analysis.md](architecture/architecture-gap-analysis.md) | Prioritized gap register and Phase 0 exit criteria |
| [architecture/domain-ownership-matrix.md](architecture/domain-ownership-matrix.md) | Canonical domain owners |
| [architecture/conflict-duplication-register.md](architecture/conflict-duplication-register.md) | Duplication and conflict candidates |
| [reports/phase-0-acceptance-report.md](reports/phase-0-acceptance-report.md) | Dated Phase 0 evidence, fixes, findings and blockers |
| [domain/canonical-entity-registry.md](domain/canonical-entity-registry.md) | One owner and tenant scope per persisted concept (79 tables) |
| [domain/context-map.md](domain/context-map.md) | Bounded contexts, their relationships and ownership rules |
| [domain/business-rules-catalogue.md](domain/business-rules-catalogue.md) | Enforced invariants, their enforcement layer, and open rules |
| [domain/domain-event-catalogue.md](domain/domain-event-catalogue.md) | State machines, business facts and proposed event contracts |
| [domain/requirements-traceability.md](domain/requirements-traceability.md) | Each target capability traced to real implementation evidence and status |
| [domain/sales-customer-lifecycle.md](domain/sales-customer-lifecycle.md) | Lead-to-customer lifecycle on existing entities, gaps and ownership |
| [domain/idea-aggregate.md](domain/idea-aggregate.md) | Idea ownership, fields, lifecycle, API, migration plan and acceptance criteria |
| [decisions/decision-log.md](decisions/decision-log.md) | Approved and proposed decisions with evidence |

## API & Contracts

| Document | Purpose |
|---|---|
| [api-contract.md](api-contract.md) | Generated API contract reference |
| [api-contract-conventions.md](api-contract-conventions.md) | API conventions, error formats, and versioning |

## Testing & Quality

| Document | Purpose |
|---|---|
| [e2e.md](e2e.md) | End-to-end journey testing (`e2e/journey.mjs`) |
| [a11y-audit.md](a11y-audit.md) | Accessibility audit methodology and route checks |
| [dev-rig.md](dev-rig.md) | Local development rig and test harness |
| [open-defects.md](open-defects.md) | Tracked open defects |

## Design System & UI

| Document | Purpose |
|---|---|
| [spacing.md](spacing.md) | Spacing tokens and layout primitives |
| [design-migration.md](design-migration.md) | Design system migration guide |
| [design-migration-final-report.md](design-migration-final-report.md) | Design migration completion report |

## Product Modules

| Module | Documents |
|---|---|
| **AI Assistant** | [ai-assistant.md](ai-assistant.md) |
| **Channel Sync** | [channel-sync.md](channel-sync.md) |
| **Chatbot Service** | [chatbot-service.md](chatbot-service.md), [chatbot-staging-runbook.md](chatbot-staging-runbook.md) |
| **Social Media** | [social-media-service.md](social-media-service.md) |
| **Website Delivery Kit** | [website-delivery-kit.md](website-delivery-kit.md) |
| **Website Pricing** | [website-pricing.md](website-pricing.md) |
| **Competitor Intelligence** | [competitor-intelligence.md](competitor-intelligence.md), [competitor-acceptance.md](competitor-acceptance.md), [competitor-brief-audit.md](competitor-brief-audit.md), [competitor-pre-implementation-audit.md](competitor-pre-implementation-audit.md), [competitor-final-report.md](competitor-final-report.md) |

## Historical PR & Issue Notes

- [docs/pr/](pr/) contains archived PR body templates and issue closing comments (`issue-12-*`, `issue-17-*`, `issue-19-*`, `issue-20-*`, `issue-21-*`).
