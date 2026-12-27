# Feature Inventory and Single Owner Map

**Issue:** [#201](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/issues/201)

**Source baseline:** `main` at `2c77acb219a660aea22fa76d1b896aa0d2052818` (2026-12-20).

**Purpose:** Map every current feature module and public surface to one target business application or one shared Platform capability. This is an ownership inventory, not a claim that the target application split or the proposed product capabilities already exist. The seven journeys ship as one app in one Vercel project (D-009), so an "application" here is an ownership boundary, not a deployment.

## Ownership rules

- A current business feature has exactly one target application owner. Cross-app readers and commands are documented as dependencies; they do not create a second owner.
- Shared identity, tenant context, API transport/contracts, UI, locale, navigation, telemetry and backend runtime stay in Platform packages/capabilities. Platform is not an eighth business application.
- Distinguish the UI owner from shared service execution. For example, Growth & Operations owns the import and job screens while the existing backend remains the central owner of database writes and background execution.
- Empty target applications remain empty until an approved feature and its API/domain owner are defined. Do not map unrelated existing screens into an empty app to make the matrix look complete.
- Baseline route, nested-state, component and API evidence lives in the [business-journey baseline](../frontend-business-journey-baseline.md), [frontend-to-backend dependency map](../frontend-to-backend-dependency-map.md), [API action catalogue](../api-action-catalogue-and-authorization.md), and [component reuse inventory](../frontend-component-reuse-inventory.md). Route-specific parity gates are in the [acceptance matrix](acceptance-matrix.md).

## Existing feature modules

The inspected source has 21 `src/features/*` modules. Nineteen modules own route-facing feature screens; `activities` also backs the separate `/follow-ups` route. `auth` and `quick-add` are shared-shell surfaces. The verified `ROUTE_PATHS` registry contains 20 authenticated paths, including `/ideas`.

| Feature module | Current surface and verified responsibility | Single target owner | Boundary to preserve |
|---|---|---|---|
| `dashboard` | `/`, `DashboardView`; workspace summaries, revenue charts, and CRM entry links | CRM & Sales | Keep metrics/record ownership in their owning services; dashboard is a composition surface. |
| `prospects` | `/prospects`, `ProspectsView`; Company-backed prospect list and stage changes | CRM & Sales | A prospect is a Company lifecycle role; do not make it the separate Idea aggregate. |
| `companies` | `/companies`, `/companies/:id`; list, detail, forms, timeline and communication context | CRM & Sales | Company remains the canonical organization record. |
| `contacts` | `/contacts`; contact list and Company relationship | CRM & Sales | Keep Contact as a distinct record linked to its Company. |
| `opportunities` | `/opportunities`; pipeline board/table, grouping and stage changes | CRM & Sales | Sales pipeline stages are not generic workflow stages. |
| `activities` | `/activities` and `/follow-ups`; one screen with activity/follow-up modes, completion and scheduling | CRM & Sales | Preserve both URLs and their shared Activity ownership. |
| `imports` | `/imports`; CSV/XLSX/Sheets intake, mapping, batch/row outcomes | Growth & Operations | Keep ingestion execution and tenant checks in the central backend; parsing primitives may be shared packages. |
| `competitors` | `/competitors`, `/competitors/:id`; directory, import, comparison, intelligence, insights, settings and finding conversion | Market Research | Keep competitor evidence and provenance distinct from Companies; preserve explicit conversion actions. |
| `ideas` | `/ideas`; Idea capture, priority/status, lifecycle transitions and explicit conversion | Venture Studio | Preserve `crm.ideas` separately from Prospect, Company and Opportunity. Research-project handoff is not implemented. |
| `assistant` | `/assistant` and shell Assistant widget; providers, chat, skills, evaluations and internal assistant proposals | Growth & Operations | Provider credentials and calls remain server-side in the shared backend; assistant proposals are not client-facing commercial proposals. |
| `campaigns` | `/campaigns`; campaigns, ICP profiles, signals, offer sources and approval | Growth & Operations | Keep campaign and consent/provider outcomes under the existing central handlers. |
| `jobs` | `/jobs`; extraction/background job creation and status/stop operations | Growth & Operations | The screen is owned here; job execution and scheduling remain centralized backend capabilities. |
| `social` | `/social`; accounts, calendar, approvals, posts, inbox, templates, chatbot and reports panels | Growth & Operations | Keep provider tokens, webhook verification, consent, idempotency and publishing server-side. |
| `websites` | `/websites`, `/websites/pricing`; site kit, quote builder, proposal sheet and pricing administration | Commercial Hub | Website pricing configuration and quote presentation do not establish a persisted client-facing CommercialProposal entity. |
| `channels` | `/channels`; channel/feed setup, token rotation and sync | Growth & Operations | Preserve public-feed and inbound access boundaries; credentials stay in server integrations. |
| `matching` | `/matching`; work posts, matching profile and match results | Growth & Operations | Keep matching data distinct from CRM sales pipeline state. |
| `reports` | `/reports`; operational reports, audit views and API contract link | Growth & Operations | Report reads remain authorized centrally; this is not a separate reporting backend. |
| `settings` | `/settings`; workspace/reference settings and API-token controls | Growth & Operations | Identity, permission checks, token scope and workspace context remain shared Platform/backend responsibilities. |
| `style` | `/style`; design-system reference screen | Shared Platform — design system | Keep as a developer reference unless product ownership is explicitly changed; it is not a business workflow. |
| `auth` | Login/auth-not-configured states across private routes | Shared Platform — identity | One verified server identity and consistent recovery behavior across apps. |
| `quick-add` | Shell-level Quick Add dialog, currently creating CRM records | CRM & Sales | Keep the CRM action owned by CRM & Sales; the shell may host the entry point. |

## Public and shell surfaces outside the feature modules

| Surface | Current behavior | Single target owner | Migration constraint |
|---|---|---|---|
| Legal and data deletion | `/privacy-policy`, `/terms`, `/data-deletion`, `/data-deletion/confirmed`; public Arabic-only content in an RTL shell | Growth & Operations — governance | Preserve public reachability and current Arabic source text. Any English legal translation requires separate approval. |
| Command palette and global search | Shell action calling the existing global-search API | Shared Platform — navigation; central API owns search | Preserve keyboard/focus behavior and authorized search results. |
| Notifications | Shell notification surface backed by the central API | Shared Platform — navigation; backend owns event data | Preserve workspace-scoped reads and visible loading/empty/error states. |
| Locale and theme controls | Arabic/English direction and theme controls in the shell | Shared Platform — i18n and design tokens | Set document language/direction and preserve RTL/LTR behavior in each app. |
| Shared dialogs, forms, focus and feedback primitives | Reused by the owning feature screens | Shared Platform — UI packages | Keep feature state, validation and API payload ownership colocated with the feature; use the component inventory before extraction. |
| Attachments, audit, telemetry and provider adapters | Cross-feature backend capabilities, sometimes surfaced in a business screen | Shared Platform/backend | Keep SQL, tenant checks, audit writes and provider secrets in the modular monolith backend. |

## Applications with no legacy counterpart

Re-read on 2026-12-27 at `main` `cd1fadf`. Both were empty at the source baseline above; neither has a screen in the legacy `src/` app, so there is no parity to prove, only the feature itself.

| Target application | Current feature inventory | Evidence |
|---|---|---|
| Solution Studio | Solution briefs with requirements, scope, risks, features and blueprint, and reusable templates: `/solutions`, `/solutions/:id`, `/briefs`, `/templates`. | `apps/solution-studio/features`, `api/_lib/solutions.ts`, `api/_lib/solutionBlueprint.ts`, migrations 0040, 0047 and 0048. |
| Delivery & Success | Delivery projects with milestones, deliverables, documents, checklist, and links to a company and an opportunity: `/projects`. Support cases, account-level health, escalation, renewal and expansion are deferred. | Scope approved in [D-013](../../decisions/decision-log.md); `apps/delivery-success/features/projects`, `api/_lib/delivery.ts`, migrations 0041 and 0046. |

Venture Studio, Market Research, Commercial Hub, CRM & Sales and Growth & Operations already have current feature owners listed above. Their future capabilities remain separate from the existing feature inventory until implementation evidence exists.

## Open verification items

1. Route-level test coverage is incomplete. Use the [acceptance matrix](acceptance-matrix.md) to add evidence per route and flow; do not infer parity from a successful build.
2. Verify nested component state, form validation, error recovery, responsive behavior, and Arabic RTL/English LTR for each migrated route.
3. Provider availability, registered callbacks and live external behavior require deployment/runtime checks; source adapters alone do not prove them.
4. Keep the modular-monolith backend and current domain ownership in place until a separately reviewed change authorizes new service or schema boundaries.
