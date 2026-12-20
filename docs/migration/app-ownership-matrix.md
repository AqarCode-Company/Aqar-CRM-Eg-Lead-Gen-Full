# App Ownership Matrix

- **Inspected ref:** `main` @ `2c77acb219a660aea22fa76d1b896aa0d2052818`
- **Evidence:** routes ([route-inventory.md](route-inventory.md)), features ([feature-inventory.md](feature-inventory.md)), services ([service-inventory.md](service-inventory.md)), actions ([api-action-catalogue.md](api-action-catalogue.md)), tables ([domain/canonical-entity-registry.md](../domain/canonical-entity-registry.md), [db/migrations](../../db/migrations)).
- **Status:** assignment for the parts the mission names explicitly; **decision required** where it does not.

## The seven applications

| App | Business responsibility | Existing capability that moves in | Target-state capability (not implemented) | Proposed URL |
|---|---|---|---|---|
| **venture-studio** | Ideas and early opportunity shaping | `/ideas` route, `crm.ideas`, `idea-*` actions (5) | venture/portfolio concepts beyond the idea aggregate | ideas.aqarcode.com |
| **market-research** | Competitor and market evidence | `/competitors` (+ detail, 7 sub-workspaces), competitor tables from migration `0001`, evidence sources and links, market needs/pains, competitor findings, competitor import | research projects, objectives, questions, hypotheses, validation results, conclusions, research reports | research.aqarcode.com |
| **solution-studio** | Solution design and product development | **none** | every capability in this app is new: workspace, brief, requirements, features, scope, feasibility, risk, alternatives, versions, approval, delivery blueprint | solutions.aqarcode.com |
| **commercial-hub** | Products, pricing, client-facing proposals | `/websites`, `/websites/pricing`, quote builder, proposal sheet, add-ons, `website_pricing_*` tables, `website-*` actions | product/service catalog, pricing plans, packages, cost calculator, versioned `CommercialProposal`, commercial terms, discounts, acceptance, revision | commercial.aqarcode.com |
| **crm-sales** | Customer acquisition and sales | dashboard, prospects, companies (+ detail), contacts, opportunities, pipeline, activities, follow-ups, quick add, search, comms timeline, audit history, imports where CRM owns them | saved views if not already implemented (not verified) | crm.aqarcode.com |
| **delivery-success** | Post-sale delivery and lifecycle | company/contact/activity/comms records cover part of the lifecycle; no dedicated entity | sales handover, client onboarding, and the rest of the post-sale lifecycle | success.aqarcode.com |
| **growth-operations** | Outreach, channels, content, matching, operations | `/campaigns`, `/social` (+ panels), `/channels`, `/matching`, `/imports`, ICP profiles, social accounts/posts/replies, chatbots, WhatsApp templates, channel feeds, work matching | — | growth.aqarcode.com |

**Not an eighth app:** Assistant (AI), authentication, tenant context, permissions, navigation, UI, i18n, telemetry and the API client are **shared platform packages**. The mission says this explicitly and the repository agrees: `pgClient`, `AuthProvider`, `I18nProvider` and `AppShell` are used by every screen.

## Shared packages

| Package | Replaces today's | Owns | Depends on |
|---|---|---|---|
| `packages/auth` | `src/firebase/*`, `LoginScreen`, `AuthNotConfigured` | sign-in, token refresh, session expiry, unauthorised handling | firebase SDK |
| `packages/tenant-context` | workspace bootstrap in `App.tsx` (`ensureWorkspaceAndSeed`, `fetchReferenceData`) | server-derived workspace identity, provisional shell defaults | `api-client` |
| `packages/api-client` | `src/services/pgClient.ts` | the only transport to `/api/db` and the non-DB endpoints | `contracts`, `auth` |
| `packages/contracts` | `docs/api-contract.*`, `api/_lib/openapiSpec.ts` | generated types for the 143 actions | — |
| `packages/permissions` | `lib/apiTokenScopes.ts`, `PRICING_ADMIN_UIDS` checks | action scopes, role checks, admin gates | `contracts` |
| `packages/navigation` | `AppShell`, `CommandPalette`, `ShellFrame`, `PublicShell`, Assistant widget mount | cross-app shell, cross-app links | `ui`, `i18n` |
| `packages/ui` | `src/components/{ui,feedback}`, `charts` (if shared) | primitives, page kit, forms, boundaries | `design-tokens` |
| `packages/design-tokens` | `src/styles/*`, style-layer guard | tokens and the guard script | — |
| `packages/i18n` | `src/i18n/*` | locale, direction, catalogs | — |
| `packages/telemetry` | `api/_lib/metrics.ts` (client side), logging conventions | client metrics/logging, error reporting | — |
| `packages/testing` | test scaffolding, fixtures | render helpers, fixtures | — |
| `packages/eslint-config`, `packages/typescript-config` | `eslint.config.mjs`, `tsconfig*.json` | shared lint and TS settings | — |
| `packages/shared-utils` | `src/lib/*` non-React helpers | formatting, normalisation, validation | — |

## Aggregate ownership (one owner per aggregate)

| Aggregate / table group | Owning app | Readers (via contract only) | Evidence |
|---|---|---|---|
| `crm.workspaces`, sectors, countries, regions, pipeline stages, sources, tags | shared platform (workspace) | every app | reference data loaded by `seedService` |
| `crm.companies`, `crm.contacts`, `crm.opportunities`, `crm.activities`, `crm.pipeline_stages` | crm-sales | market-research (linked company), commercial-hub (client), delivery-success (client) | migration `0000`, `crmService` |
| attachments, audit logs, comms (`comms-*`) | crm-sales (UI) + backend (ingest) | every app (audit) | `commsService`, audit tables |
| `crm.competitors`, `crm.competitor_*`, `crm.evidence_sources`, `crm.competitor_evidence_links`, `crm.market_needs`, `crm.market_pains`, `crm.competitor_findings` | market-research | venture-studio (origin `research_finding`), crm-sales (converted findings) | migration `0001` |
| `crm.ideas` | venture-studio | market-research / solution-studio / crm-sales only through conversion commands | migration `0034` |
| `crm.campaigns`, `crm.icp_profiles`, social accounts/posts/replies/metrics, chatbot accounts/bots/answers, message templates, channel feeds, work posts | growth-operations | crm-sales (communication timeline) | migrations `0007`, `0009`, `0011`–`0014`, `0016`, `0018`, `0020`, `0021`, `0024`, `0026`, `0027`, `0033` |
| `website_pricing_*`, website add-ons | commercial-hub | none (public read via `website-pricing-public`) | migrations `0017`, `0022` |
| assistant providers, settings, skills, evaluations, proposals | backend (capability) — screen ownership decision required | the screen that mounts it | migrations `0002`–`0005` |
| `workflow_*` | backend runtime | no UI yet | migration `0036` |
| jobs | backend execution | growth-operations / market-research screens that start them | migration `0010` |
| API tokens and rate limits | shared platform (`packages/permissions`) + backend | every app | migrations `0023`, `0031`, `0032`, `0035` |

## Cross-app commands that must exist (no direct cross-domain writes)

| Command | From → to | Why |
|---|---|---|
| convert idea → research project / solution / opportunity | venture-studio → market-research / solution-studio / crm-sales | `crm.ideas.converted_type` already names `research_project`, `solution`, `opportunity` |
| convert competitor finding → CRM record | market-research → crm-sales | `ConvertFindingDialog` does this today; after the split it must be a command, not a shared table write |
| link company as client of a proposal | commercial-hub → crm-sales (read) + commercial-hub (write) | the client record stays canonical in crm-sales |
| sales handover → onboarding | crm-sales → delivery-success | the handover entity is new; the company and contact are read-only there |

## Decision-required list (must be settled before extraction)

| # | Question | Why the repository cannot answer it | Effect if guessed wrong |
|---|---|---|---|
| D-1 | Which app owns `/assistant`? | the mission lists assistant capabilities as preserved but assigns no screen | a screen without an owner, or two apps with an assistant |
| D-2 | Which app owns `/jobs`? | it is operational and used by two domains | extraction blocks on an unowned route |
| D-3 | Do `/websites` + `/websites/pricing` belong to commercial-hub? | the mission preserves them and says website pricing is not a commercial proposal, but does not name the app | commercial-hub starts with a surface that is configuration, not commerce |
| D-4 | Is `/reports` CRM-only or cross-app? | today it reports over CRM data | a duplicate reporting stack per app |
| D-5 | Is `/style` user-facing or developer reference? | it is in the authenticated nav with no data | a dev page shipped to customers |
| D-6 | Are the four legal pages served once or per app? | they are registered with Meta at the current domain | broken compliance URLs |
| D-7 | Does `/matching` belong to growth-operations? | the mission does not name it | a route with no home |
| D-8 | Does the import engine become a shared package or a growth-operations feature? | both CRM and market-research import | duplicated parsers, two mapping engines |

## What the mission states and the repository confirms

- One central backend and database initially; independent frontends are not independent databases. Confirmed: one Express/Vercel adapter set, one PostgreSQL schema.
- No app may import another app's internal source. Today no such import exists because there is only one app; after the split this needs an automated boundary check (phase 2).
- Workspace identity is server-derived. Confirmed: `api/_lib/db.ts` derives the workspace from the verified Firebase identity; `PRICING_ADMIN_UIDS` is the only client-visible allow-list and it gates a server check, not a UI branch.
