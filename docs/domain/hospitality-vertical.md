# Hospitality vertical

## Scope and evidence

Hospitality is a business market within AqarCode, not a hotel operating system. PMS, POS,
booking engines and channel managers are potential systems to assess, integrate or deliver.
Their names do not imply that AqarCode operates them. Keep the seven applications and their
canonical records. This guide does not publish prices or establish market facts.

Phase 0 was inspected against `0bed606981585db6f385a7a2b17bc1a457edc81a` on main.
The table records source inspection and existing test locations. It does not certify a
live deployment or claim that the complete hospitality journey has passed. IMPLEMENTED
requires demonstrated behavior through persistence, API, interface and tests. PARTIALLY
IMPLEMENTED identifies a reusable foundation with a hospitality-specific gap. DOCUMENTED_ONLY
means intent without verified implementation, MISSING means no suitable implementation found,
and NOT_APPLICABLE excludes work outside this initiative.

## Capability and reuse inventory

| Capability and owner | Status and source evidence | Persistence, actions and surface | Gap and next action |
| --- | --- | --- | --- |
| Market classification, Market Research | PARTIALLY IMPLEMENTED. `api/_lib/marketSystems.ts`, `apps/market-research/features/systems/systemsCopy.ts` | `crm.sectors` market tree, `crm.market_systems` (0061); `market-systems-map`, `/systems`; `SystemsMap.test.tsx` | Use the existing business/niche/type tree. Verify which hospitality nodes exist in each workspace. Segment criteria remain configurable, with no official room thresholds. |
| Egyptian places, Platform reference data | PARTIALLY IMPLEMENTED. `db/migrations/0057_market_and_place_levels.sql`, `0058_governorate_directions.sql` | Countries and regions; market/place scope in `0059`; `research-project-save`, `/research`; `Research.test.tsx` | Select existing places for Cairo/Giza, Alexandria, Sinai, Red Sea, Luxor/Aswan and the North Coast. Check local reference coverage before adding missing places. Do not create a parallel geography. |
| Ideas and early opportunities, Venture Studio | PARTIALLY IMPLEMENTED. `api/_lib/ideas.ts`, `apps/venture-studio/features/ideas/IdeaDetailView.tsx` | `crm.ideas` (0034), `idea-convert`; `/ideas`; `IdeaDetailView.test.tsx` | Reuse optional idea links to research. An idea and a sales opportunity have different lifecycles. |
| Research and provenance, Market Research | PARTIALLY IMPLEMENTED. `api/_lib/research.ts`, `apps/market-research/features/research/ResearchProjectView.tsx` | Research projects, items, findings, validations and evidence links (0053, 0059); `research-project-save`, `research-finding-save`, `/research`; `research.integration.test.ts`, `Research.test.tsx` | Generic research exists. Add optional hospitality questions and a collection checklist. Record source, date, geography, method and certainty in the appropriate records. Do not assert unsupported market size or prices. |
| Competitors, needs and systems, Market Research | PARTIALLY IMPLEMENTED. `api/_lib/marketSystems.ts`, `apps/market-research/features/competitors/competitorService.ts` | `crm.competitors`, evidence sources (0001), market systems and pains (0061), competitor markets (0063); `/competitors`, `/systems`, `/evidence`; `marketSystems.integration.test.ts` | Collect evidence for each claim and distinguish competitor offerings from AqarCode offerings. Validate segment coverage with research, not inferred labels. |
| Company and discovery, CRM & Sales | PARTIALLY IMPLEMENTED. `packages/contracts/src/business-profile.ts`, `apps/crm-sales/features/companies/CompanyBusinessProfileCard.tsx`, `api/_lib/companyBusinessProfile.ts` | `crm.companies.business_profile` (0065); `company-business-profile-get/save`, `company-business-coverage`, `/companies/:id`; `companyBusinessProfile.integration.test.ts` | Hotel template has four editable prompts. Capture operational and qualification details without converting them into confirmed requirements or paid items. Reviewed links refer to existing market systems. |
| Cairo lead import, Growth & Operations | PARTIALLY IMPLEMENTED. `apps/growth-operations/features/imports/cairoHospitalityLeads.ts`, `ImportsView.tsx` | Existing import flow and `/imports`; `importDuplicates.test.ts` | The dataset is user-provided, not a verified census. PR #529 owns corrections. Avoid copying its data or claiming its observations are current. |
| Solution design, Solution Studio | PARTIALLY IMPLEMENTED. `api/_lib/solutions.ts`, `api/_lib/researchBriefLinks.ts`, `apps/solution-studio/features/solutions/` | Briefs/requirements/risks (0040), features and blueprints (0047), versions and alternatives (0049), research links (0081); `solution-brief-get/save`, `research-brief-links`, `/briefs`, `/solutions`; `solutions.integration.test.ts`, `researchBriefLinks.integration.test.ts` | Link reviewed findings to briefs. No hotel-specific blueprint is implied by the generic editor. |
| Commercial catalogue and pricing, Commercial Hub | PARTIALLY IMPLEMENTED. `api/_lib/marketPricing.ts`, `apps/commercial-hub/features/market-pricing/` | Global website plans/add-ons (0017, 0022), workspace market packages and promotions (0062), catalogue approval (0050); `price-package-save`, `/market-pricing`; `marketPricing.integration.test.ts` | Packages currently compose published website items and use EGP amounts. Validate per-room, property, outlet and user terms against proposal support before extending billing units. Proposed packages are drafts, never automatic prices. |
| Proposals and collections, Commercial Hub | PARTIALLY IMPLEMENTED. `api/_lib/commercialProposals.ts`, `apps/commercial-hub/features/proposals/` | Proposals (0042), brief link (0045), opportunity link (0064), collections/documents/contracts (0068–0071), installments and recurring terms/invoices (0074–0078); `commercial-proposal-save/issue/revise`, `/proposals`; `commercialProposals.integration.test.ts`, `proposalInstallments.integration.test.ts` | Reuse revision and approval flows. Validate hospitality units, accepted scope and snapshots before quoting. No automatic package selection. |
| Delivery, Delivery & Success | PARTIALLY IMPLEMENTED. `api/_lib/delivery.ts`, `apps/delivery-success/features/projects/` | Projects (0041), company/opportunity links (0046), checklist (0052), uniqueness per opportunity (0054), costs (0072); `delivery-project-link`, `delivery-onboarding-start`, `/projects`; `delivery.integration.test.ts` | Build optional templates using existing blueprint and project records. Verify acceptance criteria, responsibilities and handover on the same linked project. |
| Expansion and retention, CRM & Sales | PARTIALLY IMPLEMENTED. `apps/commercial-hub/features/proposals/UpsellSuggestions.tsx`, `api/_lib/contractRenewals.ts` | Contract renewal dates and recurring terms (0076–0078); existing proposal and opportunity surfaces; `ContractRenewals.test.tsx` | Suggestions and renewal dates do not prove an end-to-end expansion journey. Create or update an explicit opportunity and proposal without changing accepted contracts. |
| Campaigns and communications, Growth & Operations | PARTIALLY IMPLEMENTED. `api/_lib/campaigns.ts`, `api/_lib/comms.ts`, `apps/growth-operations/features/campaigns/` | Campaigns/ICP (0007, 0009), communications (0008); `/campaigns`; `CampaignsView.scope.test.tsx` | Reuse qualified company references and engagement records. Verify audience selection and activity association in a hospitality journey. |
| Dedicated hotel PMS, NOT_APPLICABLE | No operational PMS requested | No new app or database | Treat operational systems as proposed products or integrations. A separate approved product scope would be needed to build them. |
| Hotel-specific segment dashboard, MISSING | No dedicated surface found in the inspected routes | Existing research and reporting remain reusable | Add only after defining measures and confirming sufficient sourced records. |

## Data ownership and lifecycle

Venture Studio owns an optional idea. Market Research owns the research project, findings,
source references and market systems. CRM & Sales owns the company, its versioned business
profile, contact, opportunity and activities. A reviewed profile requirement can reference
a market system. Solution Studio links a finding to a brief through `research_brief_links`
and owns the brief, alternatives and blueprint. Commercial Hub links a produced proposal
to the brief and an opportunity to the company; it owns prices, proposal revisions,
acceptance, contracts and collections. Delivery & Success owns the project, milestones,
deliverables and costs, linked to the company and opportunity. Growth & Operations owns
campaigns and imports, not a second company record. Expansion returns to CRM and Commercial
Hub through an explicit new or existing opportunity and proposal.

These are distinct links, not proof of one automatic transaction. In particular verify the
accepted proposal selected for delivery and any missing link before declaring the journey
complete. Preserve legacy unlinked records rather than guessing matches by name.

## Research and commercial guidance

Use configurable segments for guest houses, hostels, boutique and independent hotels,
business and beach hotels, eco lodges, serviced apartments, resorts, luxury resorts,
chains and management groups. Room, property, outlet and employee counts, seasonality,
channels, technology maturity, budget and growth are qualification inputs, not official
cutoffs. Record a claim's source and observation date, location, method, confidence and
verification status. Label estimates and assumptions explicitly. Record competitor prices
only when sourced, including currency, period, scope and date.

Candidate packages are Digital Presence, Operations Lite, Management Pro, Hospitality ERP
and Enterprise Hotel Group. Each is a proposal for review, not a published price. Map
website, direct booking, payments, multilingual content, SEO and messaging to existing
systems where possible. Assess PMS, reservations, front desk, housekeeping, guest profiles,
folio and night audit; distribution and rate/availability synchronization; POS, kitchen
and outlet operations; finance, procurement, inventory and HR; guest experience; and
occupancy, ADR, RevPAR and group reporting. Keep third-party integration separate from
building operational software.

For each draft package record target segment, included and excluded capabilities, dependencies,
delivery effort, third-party and support costs, margin assumptions and evidence. Distinguish
setup from recurring charges and per-room, property, outlet or user units. Keep global
website pricing separate from workspace offerings and client snapshots. Only publish after
the existing approval process; never turn hypotheses into production prices.

## Phases and acceptance

| Phase | Exit evidence |
| --- | --- |
| 0 Audit | Source-backed inventory and owner map reviewed. Record concurrent work such as #529 without duplicating it. |
| 1 Market foundation | Existing market/place tree reused; an opt-in bilingual research starter creates editable questions in the existing project. Verify with UI tests and real research records before claiming end-to-end completion. |
| 2 Discovery | Extend the existing company profile with optional hospitality prompts and explicit system links. Save partial answers, reload them and verify reviewed links. |
| 3 Catalogue | Map services and draft packages to existing market systems and published items. Test billing units and approval; add a paired migration only if a demonstrated gap requires it. |
| 4 Commercialization | Link findings, briefs, selected solutions, opportunities and proposal revisions. Test price snapshots, acceptance and the selected delivery handoff. |
| 5 Delivery and expansion | Apply editable website, PMS integration and ERP delivery templates to existing projects. Verify milestones, costs and explicit expansion opportunities without changing accepted contracts. |
| 6 Analytics | Define segment conversion, adoption, contract value, recurring revenue, duration, profitability, retention and expansion using existing records. Test denominators and missing data before reporting results. |

Track work in small dependent issues and PRs. Each phase needs source and integration tests,
Arabic RTL and English LTR checks, and regression evidence before closure. Runtime and
workspace authorization acceptance remain separate checks and are not established by this
static inventory.

## Risks and open questions

| Risk | Mitigation or decision |
| --- | --- |
| Duplicate companies or taxonomy | Reuse canonical IDs; review import duplicates and existing sector/place nodes. |
| Unverified market claims | Preserve provenance and confidence; leave unsupported figures blank. |
| Website pricing mistaken for hotel pricing | Keep package drafts separate; validate unit and recurring semantics before extending storage. |
| Disconnected handoffs | Test both directions of links and preserve accepted proposal snapshots. |
| Concurrent migration work | Check main and open branches before allocating a migration number. |
| Segment definitions differ by business | Let the business configure rules; do not infer a star rating or room cutoff. |
| Delivery template scope | Confirm which work is AqarCode implementation versus third-party integration before selecting steps. |
