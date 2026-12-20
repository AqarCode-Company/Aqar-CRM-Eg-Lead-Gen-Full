# UI Presentation Decision Matrix

- **Inspected ref:** main @ 47d870a9137dca5b8afffe5bdb3176aef6966057
- **Phase:** 4 — UI Presentation Decisions
- **Status:** Evidence-backed recommendations for future review. Current composition and proposed presentation are kept separate.
- **Scope:** Select route, section, tab, drawer, modal, dialog, card, hover summary, popover, or stepper based on the user task and existing route/component evidence.
- **Implementation status:** No presentation or runtime change is authorized by this document.

## Decision rules

| Presentation | Use when | Do not use when | Required behavior |
|---|---|---|---|
| Full page | Independent objective, substantial workspace, durable URL, or long-lived task. | A brief action needs only a small amount of input and returns to the same context. | Direct URL, page title, loading/error/empty states, and a clear way back to the parent context. |
| Section | Related context improves an entity decision without creating a separate objective. | It contains a distinct long-lived task that needs a deep link or separate permissions. | Keep the canonical owner clear and label contextual data. |
| Tab / segmented view | Peer views concern the same entity/workspace and have comparable importance. | It hides unrelated processes or required actions. | Accessible selected state, keyboard operation, stable context, and URL/history behavior documented. |
| Side drawer | Inspect or perform focused work while retaining a list, board, or comparison context. | The workflow is long, multi-section, or must be independently linkable. | Focus entry/return, close behavior, narrow-screen adaptation, and unsaved-change handling. |
| Modal | Short bounded input returns to the same context. | The user must compare several records, complete many steps, or navigate related information. | Dialog name, validation summary, keyboard support, and return to the initiating context. |
| Dialog | Destructive, security-sensitive, irreversible, high-impact, or explicit approval decision. | Ordinary save or navigation that needs no confirmation. | State the consequence and available actions; do not create confirmation fatigue. |
| Card | Concise summary or clear actionable entry point. | Dense detail, several competing actions, or facts without a clear source. | Show the owner and destination; preserve accessible target size and labels. |
| Hover summary | Optional glance at nonessential information. | Essential information, actions, touch use, or keyboard-only access. | Duplicate essential content and actions in a keyboard- and touch-accessible path. |
| Popover | Small contextual information or control that remains tied to an anchor. | A full workflow, long-form content, or hidden secondary navigation. | Anchor and dismiss predictably; keep focus and screen-reader context clear. |
| Stepper | Ordered stages have real dependencies, completion checks, and resumable work. | Steps are merely a visual sequence or can be done in any order. | Save/resume where needed and explain what blocks the next step. |

## Evidence-backed screen choices

| Current surface | Verified composition | Candidate presentation | Reason and guardrail |
|---|---|---|---|
| Dashboard | DashboardView is a dedicated route and aggregates other domains. | Full page with summary cards and explicit destinations. | Cards summarize domain-owned records; do not imply dashboard owns them. Trace every widget target and data permission first. |
| Prospects | ProspectsView is a dedicated route with stage actions. | Full page with list/filters; short stage changes remain inline or use a small bounded control. | Preserve stage meaning and route; verify server guard and action feedback before changing interaction. |
| Companies and Contacts | Separate directory routes; Company detail is URL-backed. | Full pages for directories and Company detail; sections for related records; a drawer may support quick inspection from a list. | Do not hide substantial company work in a drawer or merge Company and Contact ownership. |
| Opportunities | OpportunitiesView composes existing board/table views. | Full page; keep board/table as peer views if both remain useful. | A pipeline transition is a domain action with guards, concurrency, and audit, not a tab-only visual change. |
| Activities and Follow-ups | Separate URLs select modes in one ActivitiesView. | Retain route entry points; share the component and use clearly named view/filter controls. | A presentation refactor must preserve direct access and mode semantics; consolidation is not approved here. |
| Imports | ImportsView hosts import work. | Full-page workspace; use a stepper only for a genuinely ordered upload → map → validate → import → review sequence. | Verify actual resumability, duplicate/undo behavior, errors, and supported entity types before designing steps. |
| Competitor workspaces | One /competitors route with segmented states; competitor detail has its own URL. | Keep related workspaces as tabs/segmented states; detail as full page; comparison as a substantial workspace. | Current subview state is not URL-backed. Record navigation/history behavior before promoting or splitting subviews. |
| Social workspaces | SocialView composes segmented/lazy-loaded workspaces. | Same-workspace tabs/segments with accessible selected state; separate page only when a user objective and deep-link requirement are proven. | Trace provider authorization, state machine, and URL behavior first. |
| Campaigns, Jobs, Channels, Matching, Reports | Each has a dedicated route and feature entry component. | Full pages for distinct objectives; sections/tabs only for verified peer views within the same feature. | Do not merge background execution status with business lifecycle status or combine domains by visual convenience. |
| Websites and pricing | WebsitesLanding is a dedicated route; /websites/pricing is URL-backed nested state. | Full page for website/quote task and full nested page for pricing access. | Preserve distinct pricing access and do not treat it as a client CommercialProposal without an explicit domain contract. |
| Settings | SettingsView is a dedicated route with internal setting navigation. | Full settings page with sections or tabs for peer configuration areas. | Credential and permission changes must remain explicit and auditable; do not bury security-sensitive controls in a popover. |
| Assistant | AssistantView is a route; AssistantWidget is mounted across authenticated routes. | Keep the durable assistant workspace as a full page; keep the shell entry lightweight and contextual. | Exact widget interaction is not decided here. Preserve user context and distinguish internal AssistantProposal from client proposal. |
| Quick Add | App shell opens QuickAddDialog to create a Company and may open the result. | Modal for the bounded creation flow; route to Company detail only on the existing explicit path. | Keep validation, duplicate handling, focus return, and permission failure visible. Do not grow the modal into a multi-domain wizard. |
| Notifications | AppShell renders a small anchored panel with reminders and routes to Activities. | Popover/panel with an explicit “view all” destination. | Keep notification summary concise; ensure keyboard dismissal, focus return, and loading/error/empty states. |
| Command palette | AppShell opens CommandPalette from Ctrl/Cmd+K. | Modal command/search surface. | Keep commands labeled and keyboard-operable; search result destinations must be predictable. |
| Public legal pages | Privacy, Terms, and data deletion pages are explicit public routes outside the authenticated shell. | Full pages. | Keep these reachable without login; do not put legally important information in hover or transient overlays. |
| Style guide | StyleGuideView is a dedicated route currently in navigation. | Full page while it remains a maintained reference; placement remains a product decision. | Decide whether it is user-facing or development-only before changing discoverability. |

## Interaction and state checks

For each future presentation change, verify the states relevant to that task: loading, empty, success, validation, disabled, API error, forbidden, partial data, unsaved changes, concurrent update, keyboard/focus, narrow screen, Arabic RTL, and English LTR. Do not claim every state applies to every surface; choose the applicable cases and document exceptions.

Use existing design-system primitives and translation keys. Keep business/domain types with their owning feature and component props colocated. Do not add a frontend-only source of business truth or change API/schema/permissions through a UI-only decision.

## Open questions before implementation

1. Which summary cards and related records are most useful on Company and Opportunity detail, based on existing actions and permissions?
2. Which Competitor and Social subviews need reloadable deep links and browser history?
3. Can the existing import process resume between steps, and which error states must be reviewable after exit?
4. Is Style a product destination or development reference?
5. What context may the AssistantWidget receive from each route, and how is that context disclosed and cleared?

## Next phase

Build the [screen consolidation register](frontend-screen-consolidation-register.md) using the above presentation criteria, current evidence, route callers, permissions, tests, and accessibility/responsive/RTL/LTR impact. Classify each item as keep, merge, tab, section, drawer, modal, popover, workflow step, or deprecate only when evidence supports it. No route or feature removal is approved by this matrix.

## Evidence

- [Navigation Architecture](frontend-navigation-architecture.md)
- [Screen Responsibility Matrix](frontend-screen-responsibility-matrix.md)
- [Business Journey Map](frontend-business-journey-map.md)
- [Frontend-to-Backend Dependency Map](frontend-to-backend-dependency-map.md)
- [Action-Level Authorization Matrix](../security/action-level-authorization-matrix.md)
- [Product-flow skill presentation and safety criteria](../../.agents/skills/frontend-product-flow-architect/SKILL.md)
- [Frontend design direction and interaction states](../../.agents/skills/frontend-design/SKILL.md)
- [React semantics, client state, and responsive guidance](../../.agents/skills/react-best-practices/SKILL.md)
- [Accessibility and bilingual review guidance](../../.agents/skills/web-design-guidelines/SKILL.md)
- [Arabic UX content and RTL/LTR guidance](../../.agents/skills/arabic-ux-content/SKILL.md)