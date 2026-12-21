# Frontend Business Journey Map

- **Inspected ref:** `main` at `2c77acb` (reconciled for Issue #201 on 2026-12-20)
- **Phase:** 1 — Business Journey Mapping
- **Status:** Evidence-backed first map. Current routes and target lifecycle are mapped; exact actions, role authorization, transition conditions and recovery states remain incomplete where noted.
- **Purpose:** Connect current screens to the user's business work and show where the roadmap proposes new lifecycle capabilities. This map does not authorize new routes or product behavior.

## Evidence conventions

- **Existing / verified:** a current route, view, service, entity, or API action is visible in source or a current architecture document.
- **Existing / incomplete:** the capability exists, but transition, authorization, full data contract, recovery, or E2E evidence is not complete.
- **Proposed:** a roadmap target, not an implemented capability.
- **Unknown / decision needed:** current code and docs do not establish the behavior.

The route and component evidence is maintained in [Frontend Business-Journey Baseline](frontend-business-journey-baseline.md) and [Frontend Screen Responsibility Matrix](frontend-screen-responsibility-matrix.md). Service/action boundaries are in [Frontend-to-Backend Dependency Map](frontend-to-backend-dependency-map.md). Canonical entity semantics and target workflow rules are in [Domain Ownership Matrix](domain-ownership-matrix.md) and [Workflow Catalogue](workflows-catalog-and-diagrams.md).

## Current user journeys

| Journey | Entry and user objective | Existing entities and screens | Observed actions / outcome | Logical next step and evidence status |
|---|---|---|---|---|
| Prospect triage | Enter /prospects; review prospect records and change a prospect stage | Prospect service operates over CRM Company data; ProspectsView | Loads prospect overview/list and supports server-side stage changes. The checked-in E2E journey opens this route and changes a stage. | A Company detail or Opportunity may be a later business step, but automatic handoff/qualification behavior is not verified. Existing route and actions; journey continuation incomplete. |
| Idea discovery | Enter /ideas; capture, prioritize and move an Idea through its implemented lifecycle | `crm.ideas`, `IdeasView`, `ideaService`, server Idea actions | Create/edit, transitions and explicit Opportunity conversion are visible in the current API/feature. | ResearchProject handoff and client research scope are not implemented; keep Idea distinct from Prospect/Company and Opportunity. Existing feature; lifecycle implementation is not proof of an end-to-end research journey. |
| Company and contact work | Enter /companies or /contacts; create, find, inspect, or maintain an organization and its people | Company, Contact, related Activity, Opportunity, attachment and communications capabilities; CompaniesView, CompanyDetailView, ContactsView | Company list/detail and contact list are explicit routes. E2E creates a Company. CRM service is the primary service boundary; company detail can include related timeline/comms surfaces. | User can continue into an Opportunity or activity from CRM context, but full action-to-route linkage, permissions and state preservation need tracing. Existing; incomplete. |
| Opportunity pipeline | Enter /opportunities; review sales work and advance a qualified commercial pursuit | Opportunity and PipelineStage; OpportunitiesView, KanbanBoard and OpportunitiesTable | Current UI provides board/table composition; source imports fetchBoardData and transitionOpportunityStage. | Next stage is the configured sales pipeline stage. This is not a reusable cross-domain workflow. Transition guards, role rules and recovery need exact handler/test mapping. Existing; incomplete. |
| Activity and follow-up | Enter /activities or /follow-ups; record work and manage follow-ups | Activity, Company, Contact; one ActivitiesView component in two modes | Current route state selects the mode; CRM service provides activity listing and follow-up completion/scheduling. | A linked Company/Contact/Opportunity is context. No lifecycle engine or automatic next-stage behavior is verified. Existing; incomplete. |
| Competitor and market intelligence | Enter /competitors; inspect market vendors, services, pricing, evidence and findings | Competitor, CompetitorService, pricing observations, EvidenceSource, MarketNeed, MarketPain and CompetitorFinding | One route contains directory, overview, import, compare, intelligence, insights and settings workspaces plus a competitor detail URL. Competitor imports reuse the import pipeline. | A finding may be converted toward an Opportunity through a contextual flow, but its lifecycle, approval and authorization need end-to-end verification. Existing intelligence; no ResearchProject lifecycle verified. |
| Outreach and communications | Enter campaigns, social, channels, jobs, assistant or Company context according to the task | Campaign/ICP, social posts/replies, chatbot, message templates, channel feeds, jobs, communications and assistant proposals | These capabilities have separate service and provider/action boundaries. Social is a composed workspace; shell-level assistant and Quick Add surfaces cross routes. | No single verified flow connects a commercial proposal to delivery, support, renewal and client success. Existing capabilities; full cross-module journey is not verified. |
| Website discovery and quote | Enter /websites; assemble a website/quote context and inspect pricing where authorized | Website/quote and pricing configuration | WebsitesLanding composes WebsitesView and quote builder; /websites/pricing is a nested URL state with a distinct API access path. | Whether this capability is a product/service offer in the universal lifecycle is not decided by route presence. Existing capability; lifecycle integration unknown. |

### Shared journey dependencies

1. Authenticated routes depend on workspace bootstrap/reference data in the application shell before normal screen rendering.
2. UI navigation grouping and visibility do not establish API authorization. Server identity, workspace scope, role and related-record rules must be checked at the handler.
3. Route state covers the route key plus Company detail, Competitor detail and website pricing. Full deep-link, back/forward, and state restoration coverage is not established for every nested state.
4. One screen may span several domain responsibilities (notably Social and Competitor Intelligence). Screen composition does not merge data ownership.
5. The current E2E path gives direct browser evidence only for dashboard, Company creation and prospect stage change. Other route coverage must be verified from their specific tests and the browser audit harness.

## Proposed Universal Business Lifecycle

The ordered target below comes from the approved direction in docs/roadmap/universal-platform-evolution-plan.md. “Approved direction” means the platform concept is recorded in the roadmap; it does not mean its entities, screens or transitions are implemented.

| Stage | User goal and candidate entry | Canonical data / current support | Decisions, result and next stage | Status and open evidence |
|---|---|---|---|---|
| 1. Idea & discovery | Capture a hypothesis, origin, target audience, sector, owner and priority | `crm.ideas` and `/ideas` implement Idea records, priority/status, lifecycle actions and conversion. Prospects are not Ideas. | Existing Idea actions can transition and convert to supported CRM targets; a ResearchProject handoff is not implemented. | Idea aggregate is existing; universal research handoff and role/record authorization remain open. |
| 2. Market research | Investigate a market or client context and collect traceable sources, observations and conclusions | Existing Competitor, EvidenceSource, MarketNeed, MarketPain, CompetitorFinding, pricing and evidence-link capabilities can be reused where semantics fit. No ResearchProject lifecycle is verified. | Decide which needs/pains have adequate evidence; proceed to validation or collect more evidence. | Research primitives exist; project orchestration is proposed. Define internal/client scope, record-level confidentiality, evidence provenance and review states. |
| 3. Problem validation | Establish affected segments, severity, frequency, impact, workarounds and willingness-to-pay signals | MarketNeed and MarketPain plus evidence links exist. A single universal validation state and its transition rules are not verified. | Validate, reject, or return to research; validated problems can seed solution candidates. | Existing concepts / incomplete validation journey. Do not create duplicate problem/finding models. |
| 4. Solution design | Compare possible responses, feasibility, scope, cost, time, assumptions, risks and outcomes | No canonical Solution aggregate or solution-evaluation screen is verified. | Select, revise, or reject a candidate; selected solution can enter commercialization. | Proposed. Define ownership, versioning, estimates, evaluation decisions and domain/API contracts. |
| 5. Commercialization | Qualify a sales pursuit and prepare an offer with scope, price, currency, validity, schedule and approvals | Opportunity and PipelineStage exist. AssistantProposal is an internal assistant mutation proposal, not a client-facing CommercialProposal. | Create/advance Opportunity; draft and revise CommercialProposal; approve, send, accept, reject, or renegotiate. | Opportunity support exists; CommercialProposal and its lifecycle are proposed. Define conversion and revision semantics. |
| 6. Client engagement and success | Coordinate onboarding, delivery follow-up, communication, support, feedback, renewal and expansion | Company, Contact, Activity, communications, campaigns and channel/social capabilities exist. Dedicated engagement/support lifecycle is not verified. | Continue engagement, resolve support, renew/expand, or record new feedback/ideas. | Reuse existing records first. Trace coverage before proposing another Client or Support entity. |
| Cross-stage workflow coordination | Make ordered work, assignments, approvals, due dates and history visible across a selected journey | A reusable versioned WorkflowTemplate/WorkflowInstance API and tables exist on main; no designer UI or domain subject binding is present. | A guarded transition invokes a domain command and preserves domain state, authorization and audit history. | Backend runtime exists; cross-domain orchestration UI and subject contracts remain proposed. Workflow status stays separate from Idea, Opportunity, Company or other domain status. |

### Example scenario: hotel market discovery

This is a scenario to validate the conceptual map, not evidence of an implemented hotel workflow or market research result.

1. Select Hospitality → Hotels as the intended specialization and capture a hypothesis. Reuse the existing sector taxonomy if it matches; do not treat a Company or Prospect row as the Idea.
2. Organize competitor, service, pricing and customer evidence. Existing competitor and evidence features provide research inputs; a ResearchProject container and client/internal scope are not verified.
3. Link observed needs/pains to evidence, segment and validation decisions. Do not turn unsupported estimates into verified facts.
4. Compare candidate solutions, delivery scope, cost and risk. This stage has no canonical Solution record verified.
5. Link the selected response to an existing Opportunity where the sales meaning fits; keep a new versioned client-facing CommercialProposal distinct from assistant suggestions.
6. Reuse Company, Contact, Activity and communication capabilities for delivery follow-up. A distinct client-success lifecycle remains a gap to verify.

No hotel-specific regulations, market size, pricing, willingness-to-pay, or customer findings are asserted here.

## Phase 1 gaps and completion gate

Before calling the journey map complete, trace each current journey's primary and contextual controls to service methods, API action/generic CRUD operation, server handler, authorization checks, persistence, tests and recovery behavior. For proposed stages, record each missing owner, contract, permission decision, transition and dependency without inventing behavior.

Phase 1 is complete only when every journey has a verified entry point, objective, prerequisites, entities, actions, decisions, permissions, outcomes, recovery path, and next logical stage—or an explicit unknown/decision/blocker. This document is a first pass: exact transition criteria and permission evidence remain incomplete. No redesign or code change is included.
