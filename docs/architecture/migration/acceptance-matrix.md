# Next.js Migration Acceptance Matrix

**Issue:** [#201](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/issues/201)

**Baseline:** current source at `main` commit `2c77acb`, 2026-12-20

**Use:** Required evidence for future route-by-route migration PRs. This document is a gate, not a claim that a route has already migrated.

## Current route-to-destination parity

First cutover keeps the current URL. App Router route groups may change internal ownership without changing these paths. Every line is required; nested state is part of its parent route's contract.

| Current URL/state | Current surface | Single target owner | Required parity evidence |
|---|---|---|---|
| `/` | Dashboard | CRM & Sales | Direct load, authenticated bootstrap, summaries/actions, empty/error state, links to canonical records |
| `/prospects` | Prospect directory/stage controls | CRM & Sales | Company-backed rows, permitted stage change, server persistence, keyboard operation |
| `/ideas` | Idea intake, scoring/status and conversion | Venture Studio | Create/edit, validation, lifecycle transition, Company/Sector relation and conversion behavior |
| `/companies` | Company directory | CRM & Sales | Search/filter/page, create/edit, Quick Add entry, tenant-scoped records |
| `/companies/:id` | Company detail, related context, timeline/comms, forms | CRM & Sales | Refresh/deep link, missing/forbidden record, related data and return/history behavior |
| `/contacts` | Contact directory and linked company context | CRM & Sales | Contact create/edit, company relation, tenant checks and error recovery |
| `/opportunities` | Opportunity board/table and stage flow | CRM & Sales | Create/update/stage transition, filters, concurrency/error states and canonical company relation |
| `/activities` | Activity mode | CRM & Sales | Create/update/complete, parent links, timezone and reminder effects |
| `/follow-ups` | Follow-up mode of `ActivitiesView` | CRM & Sales | Due/overdue/reschedule/complete states and same underlying Activity ownership |
| `/imports` | Import mapping, preview, batches, row outcomes and history/undo where enabled | Growth & Operations | Supported entities, file/sheet inputs, duplicates, row errors, retry/undo limits and resulting records |
| `/competitors` | Directory, overview, import, compare, intelligence, insights, settings | Market Research | All seven in-memory subviews, evidence provenance, refresh and permission behavior; preserve tab state behavior or approve new deep links |
| `/competitors/:id` | Competitor detail | Market Research | Direct link, missing/forbidden state, child evidence, company link and back behavior |
| `/assistant` | Provider/settings, chat, proposals, skills and evaluations | Growth & Operations | Provider configuration, chat, approve/decline/apply separation, skill CRUD/import, evaluation and secret boundaries |
| `/campaigns` | ICP/campaign setup and approval | Growth & Operations | Save, delete, approve, signal/offer dependencies, consent and provider outcome where applicable |
| `/jobs` | Background job list/create/run/stop | Growth & Operations | Auth, idempotency, progress, retry/stop, failure recovery and no duplicate job |
| `/social` | Accounts, calendar, approval, inbox, templates, chatbots and report | Growth & Operations | Seven tabs, OAuth, content generation/edit, approve/reject/schedule/publish, reply review/send, templates and provider error recovery |
| `/websites` | Website kit/presets and quote builder | Commercial Hub | Quote calculations from the public pricing source, plan output, input validation and locale-specific formatting |
| `/websites/pricing` | Pricing/add-on administration and history | Commercial Hub | Admin gate, save/version/history, public-vs-admin separation and rollback/recovery behavior |
| `/channels` | Channel feed setup, rotation and sync | Growth & Operations | Token lifecycle, add/remove/rotate, sync outcome, expiry and access boundary |
| `/matching` | Work-post matching and skill profile | Growth & Operations | Add/status/remove, profile save, scoring explanation and privacy/tenant behavior |
| `/reports` | Reports/audit data and OpenAPI link | Growth & Operations | Every report source, permissions, freshness, empty/error state, and contract-link behavior |
| `/settings` | Workspace and reference configuration | Growth & Operations | Workspace updates, reference refresh, validation, provider/token secret redaction and unauthorized states |
| `/style` | Design-system reference surface | Shared Platform (developer reference) | Preserve intended audience/access or get an explicit decision; do not mistake it for a business workflow |
| `/privacy-policy`, `/terms` | Public legal content; current source text is Arabic-only and `PublicShell` hardcodes RTL | Growth & Operations (governance) | Reachable without login; preserve Arabic source text and current route/link behavior; verify the document language/direction, mobile reading and Meta-facing links. English legal translation is not current migration parity and requires separate approval. |
| `/data-deletion`, `/data-deletion/confirmed` | Public Arabic-only data-deletion entry and confirmation in the hardcoded RTL public shell | Growth & Operations (governance) | Public reachability, preserve current Arabic content, request/callback semantics, verification, confirmation state, document language/direction and no accidental authentication gate. English legal translation is separate approved scope. |
| No path (auth state at any private path) | Login / auth-not-configured fallback | Shared Platform (identity) | Preserve return path, session recovery, auth-not-configured/error state and verified server identity |
| No path (shell surface) | AppShell navigation, command palette, reminders/notifications, Quick Add, assistant widget | Shared Platform presentation; reminder data and Quick Add business action are owned by CRM & Sales; Assistant experience is owned by Growth & Operations | Keyboard/focus, route/history integration, access, loading/error/empty states and cross-route context |

Solution Studio and Delivery & Success have no implemented route in this baseline. Their absence is documented, not waived; new behavior must be approved and inventoried before acceptance rows are added.

## Shared acceptance gates for every migrated route

| Gate | Pass evidence required |
|---|---|
| URL and browser compatibility | Direct entry, refresh, back/forward, nested identifier, query/hash behavior, unknown path behavior, external/deep links, and one declared Next route owner. |
| Feature parity | Existing visible actions, forms, validation, lifecycle states, related context, exports/imports, provider touchpoints and side effects all have a before/after comparison. No feature disappears because a route or component was not noticed. |
| API and data boundary | Same canonical owner and API action/DTO semantics; tenant context derived server-side; record relationships and per-action authorization preserved. No browser-to-Postgres access and no new schema needed for a UI move. |
| State and recovery | Loading, empty, success, validation, network/API error, forbidden, missing/deleted record, retry, partial data, unsaved changes and concurrent update outcomes checked for each flow. |
| Locale and direction | On surfaces that currently consume the Arabic/English catalogs, verify both locales, RTL/LTR, mixed-direction identifiers, numbers, dates, tables and locale switching. Public legal pages are an explicit baseline exception: their source content is Arabic-only and the shell hardcodes RTL; preserve that behavior and do not claim English legal parity without separately approved translated content. |
| Responsive and accessible interaction | Mobile and desktop; keyboard-only operation, focus order/restore, labels, dialogs, segmented controls, table alternatives, reduced motion and screen-reader landmarks. |
| Integration and security | Provider secrets stay server-side; OAuth/webhook state and signatures, token scope, workspace and related-record isolation, rate limits, idempotency, audit and retries are tested where the route invokes them. |
| Rollback | Previous frontend remains deployable and can be restored without data loss; the migrated API does not require an irreversible schema cutover. |
| Evidence | Exact PR head and commit, commands/CI jobs, route results, screenshots or browser artifacts where useful, and known unverified areas are recorded. Static build alone does not prove user-flow parity. |

## Current evidence baseline

- At inspected source commit `2c77acb`, `src/App.tsx` declares 20 authenticated route keys/paths, including `/ideas`, and conditionally composes their feature screens. `src/components/layout/AppShell.tsx` includes all 20 in its current navigation groups and supplies the command palette, reminders, and Quick Add entry.
- `e2e/journey.mjs` currently proves one browser/database journey: sign-in, create a Company, change its Prospect stage by keyboard, then read the persisted Company from PostgreSQL. It is not a complete route-by-route migration suite.
- Unit and API integration tests exist under feature/service/API modules, but their presence is not route parity proof. Use the current test suite as baseline and add route evidence per migration slice.
- Browser route coverage and deployed provider callback behavior remain unverified by this inventory. Source does show Telegram's Vercel rewrite and Express route; verify each deployed adapter and the registered external callback before acceptance. Do not mark runtime rows accepted from documentation alone.
- At the same inspected baseline, the repository had 127 test files by path count across 12 areas; this is an inventory count, not a test result. The only E2E journey in `e2e/journey.mjs` exercises sign-in, `/`, `/companies`, and `/prospects`, changes a Prospect stage, and reads the persisted Company from PostgreSQL. That is not route-by-route migration evidence; the matrix rows above still require exact-flow evidence for every route.

## Completion rule

A route group is accepted only when its row and all applicable shared gates pass on the exact code being proposed. Issue #201's no-loss inventory is complete when all current feature rows have one owner and one route/API destination; the Next.js migration remains incomplete until all rows are implemented, verified, and cut over under the roadmap gates.
