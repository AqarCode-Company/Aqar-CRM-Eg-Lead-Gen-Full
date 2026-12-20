# Documentation Index

Welcome to the **AqarCode CRM** documentation hub. This index maps every authoritative document in the repository.

## Core Engineering Documentation

| Area | Document | Purpose |
|---|---|---|
| **Architecture** | [architecture/overview.md](architecture/overview.md) | System architecture, frontend/backend boundaries, Express & Vercel adapters |
| **Architecture** | [architecture/frontend-business-journey-baseline.md](architecture/frontend-business-journey-baseline.md) | Phase 0 frontend route, feature, and domain crosswalk for journey-based design |
| **Architecture** | [architecture/frontend-business-journey-map.md](architecture/frontend-business-journey-map.md) | Phase 1 crosswalk of current journeys and proposed lifecycle stages |
| **Architecture** | [architecture/frontend-screen-responsibility-matrix.md](architecture/frontend-screen-responsibility-matrix.md) | Current route and shared-surface responsibility audit with open evidence gaps |
| **Architecture** | [architecture/frontend-navigation-architecture.md](architecture/frontend-navigation-architecture.md) | Verified current navigation and proposed task-led route grouping |
| **Architecture** | [architecture/ui-presentation-decision-matrix.md](architecture/ui-presentation-decision-matrix.md) | Evidence-backed choices for page, section, tab, drawer, modal, and other UI presentations |
| **Architecture** | [architecture/frontend-screen-consolidation-register.md](architecture/frontend-screen-consolidation-register.md) | Evidence and status for preserving, reusing, or considering consolidation of current screens |
| **Architecture** | [architecture/frontend-component-reuse-inventory.md](architecture/frontend-component-reuse-inventory.md) | First-pass inventory of shared UI modules, representative consumers, and reuse guardrails |
| **Architecture** | [architecture/frontend-interaction-state-matrix.md](architecture/frontend-interaction-state-matrix.md) | Verified shell states and feature interaction, failure, and recovery evidence gaps |
| **Development** | [development/setup.md](development/setup.md) | Prerequisites, installation, local dev server, and troubleshooting |
| **Database** | [database/overview.md](database/overview.md) | PostgreSQL/Neon setup, 25 versioned migrations (`0000`–`0024`), and isolation |
| **Database** | [backup-restore.md](backup-restore.md) | Backup and restore procedures and drill verification |
| **Security** | [security/overview.md](security/overview.md) | Auth flow, workspace isolation, rate limiting, and secret management |
| **Security** | [security/action-level-authorization-matrix.md](security/action-level-authorization-matrix.md) | Per-action authorization requirements |
| **Security** | [security/backend-referential-integrity-audit.md](security/backend-referential-integrity-audit.md) | Cross-workspace relationship integrity findings |
| **Deployment** | [deployment/overview.md](deployment/overview.md) | Express vs Vercel deployment, CI/CD workflows, and health checks |
| **Observability** | [observability.md](observability.md) | Structured logs, metrics, and alert checks |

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
