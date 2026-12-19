# Target-State Logical ERD

**Purpose:** Logical direction only. Existing and proposed entities are explicitly distinguished. This is not executable SQL and does not assert unverified cardinalities.

## Verified existing entities

- Workspace, Sector, Company, Contact, Opportunity, PipelineStage, Activity
- Competitor, CompetitorService, CompetitorPricingObservation, CompetitorMarketPresence, CompetitorDigitalPresence, CompetitorTechClaim, CompetitorReview, CompetitorFinding
- EvidenceSource, CompetitorEvidenceLink, CompetitorCompanyLink, MarketNeed, MarketPain
- Campaign, CampaignTarget, Attachment, SocialAccount, ICPProfile, communication/channel entities (exact table map pending full migration extraction)

## Proposed entities

Idea, ResearchProject, Solution, CommercialProposal, WorkflowTemplate, WorkflowTemplateVersion, WorkflowStageDefinition, WorkflowTransitionRule, WorkflowInstance, WorkflowStageRun, WorkflowAssignment, WorkflowApproval, WorkflowEvent.

## Logical relationships

```mermaid
erDiagram
  WORKSPACE ||--o{ COMPANY : scopes
  WORKSPACE ||--o{ IDEA : scopes_proposed
  WORKSPACE ||--o{ RESEARCH_PROJECT : scopes_proposed
  SECTOR ||--o{ COMPANY : classifies
  SECTOR ||--o{ IDEA : classifies_proposed
  COMPANY ||--o{ CONTACT : has_required_company_id
  COMPANY ||--o{ OPPORTUNITY : has_required_company_id
  COMPANY ||--o{ ACTIVITY : has_required_company_id
  CONTACT o|--o{ ACTIVITY : optional_contact_id
  OPPORTUNITY o|--o{ ACTIVITY : optional_opportunity_id
  COMPANY ||--o{ ATTACHMENT : has_required_company_id
  OPPORTUNITY o|--o{ ATTACHMENT : optional_opportunity_id
  COMPETITOR ||--o{ COMPETITOR_SERVICE : offers
  COMPETITOR o|--o{ COMPETITOR_FINDING : optional_competitor_id
  COMPANY o|--o{ COMPETITOR_FINDING : optional_company_id
  EVIDENCE_SOURCE o|--o{ MARKET_NEED : optional_evidence_source_id
  EVIDENCE_SOURCE o|--o{ MARKET_PAIN : optional_evidence_source_id
  COMPANY o|--o{ SOCIAL_ACCOUNT : optional_company_id
  COMPANY ||--o{ CAMPAIGN_TARGET : required_company_id
  CONTACT o|--o{ CAMPAIGN_TARGET : optional_contact_id
  IDEA ||--o{ RESEARCH_PROJECT : investigated_by_proposed
  RESEARCH_PROJECT }o--o{ EVIDENCE_SOURCE : references_proposed
  RESEARCH_PROJECT }o--o{ MARKET_NEED : evaluates_proposed
  RESEARCH_PROJECT }o--o{ MARKET_PAIN : evaluates_proposed
  MARKET_PAIN ||--o{ SOLUTION : addressed_by_proposed
  SOLUTION }o--o{ OPPORTUNITY : commercialized_through_proposed
  OPPORTUNITY ||--o{ COMMERCIAL_PROPOSAL : offered_by_proposed
  WORKFLOW_TEMPLATE ||--o{ WORKFLOW_TEMPLATE_VERSION : versions_proposed
  WORKFLOW_TEMPLATE_VERSION ||--o{ WORKFLOW_INSTANCE : instantiated_as_proposed
  WORKFLOW_INSTANCE ||--o{ WORKFLOW_STAGE_RUN : executes_proposed
  WORKFLOW_INSTANCE ||--o{ WORKFLOW_EVENT : records_proposed
```

## Cardinality legend

- `||` means the child row requires exactly one parent reference in the inspected schema.
- `o|` means the child reference is nullable (zero or one parent).
- `o{` means zero or many child rows. Optional links are intentionally marked; do not turn them into required relationships in migrations or UI validation without a domain decision.
- Proposed relationships remain conceptual and must not be treated as existing FKs.

## Design constraints

- Every proposed tenant-owned record must be workspace-scoped and enforce authorization server-side.
- ResearchProject must distinguish internal and client-specific scope; client scope needs a Company/client context and record-level access policy.
- Idea lifecycle status must not be conflated with WorkflowInstance execution status.
- WorkflowInstance pins an immutable template version; instance overrides are explicit and auditable.
- CommercialProposal is versioned and client-facing; it is not the Assistant Proposal record.
- ResearchProject organizes evidence and findings; it does not replace EvidenceSource, MarketNeed, MarketPain, or CompetitorFinding.
- Relationships and cardinalities above are conceptual; verify FK feasibility and domain ownership before migration design.

## Open questions

1. Does the existing evidence-link schema support non-competitor entities with sufficient confidentiality controls?
2. Can an Opportunity relate to multiple solutions/proposals, or does the product require a separate junction entity?
3. What are the exact Company client/prospect lifecycle attributes and permissions?
4. Are workflow assignments and approvals workspace-user scoped or role/team scoped?
5. What audit/event retention and immutability requirements apply?
