# Bounded Context Map

- **Purpose:** Name the product's bounded contexts, what each owns, and how they relate, before new aggregates are designed.
- **Source baseline:** Repository snapshot verified 2026-12-20 (no `.git`). Grounded in the actual feature modules and the 79 tables recorded in the [Canonical Entity Registry](canonical-entity-registry.md).
- **Status:** Current contexts are evidence-backed; contexts marked *proposed* do not exist as code or storage. `docs/agents/domain.md` keeps a single-context layout provisionally; this map records the stronger boundaries that the repository already demonstrates, and must not be read as authorization to create new tables.

## 1. Contexts

| # | Context | Type | Status | Canonical storage / modules | Owns |
|---|---|---|---|---|---|
| C1 | Platform Identity & Tenancy | Generic | Current | `workspaces`, `users`, `api_tokens`, `api_rate_limits`; `api/_lib/db.ts` (identity), `tokenAuth.ts` | Tenant root, verified identity, API-token scopes, rate-limit records |
| C2 | CRM Core | Core | Current | `companies`, `contacts`, `opportunities`, `activities`, `attachments`, `saved_views`, `audit_logs`, `pipeline_stages`; `src/features/{companies,contacts,opportunities,activities,dashboard,prospects}` | Company/contact records, the sales opportunity and its pipeline, the activity timeline, audit records |
| C3 | Sales Engagement & Communications | Supporting | Current | `campaigns*`, `icp_profiles`, `email_*`, `comms_events`, `comms_outbox`, `sources`, `tags`; `api/_lib/{campaigns,comms,messageTemplates}.ts` | Campaign planning, communication history and outbox delivery |
| C4 | Market Intelligence | Supporting | Current | `competitors*`, `evidence_sources`, `competitor_evidence_links`, `competitor_company_links`, `market_needs`, `market_pains`, `competitor_findings`; `src/features/competitors` | Competitor identity, evidence provenance, market problems and interpreted findings |
| C5 | AI Assistant | Generic | Current | `assistant_*`; `api/_lib/{assistant,assistantSkills,assistantEval,assistantTools,proposalApply}.ts` | Provider configuration, chat, skills, evaluations, internal change proposals |
| C6 | Social, Channels & Chatbot | Supporting | Current | `social_*`, `channel_*`, `chatbot*`, `whatsapp_templates`, `channel_feeds*`; `api/_lib/{social*,channel*,chatbot*}` | External channel accounts, inbound/outbound conversations, publishing, calendar feeds |
| C7 | Commercial Configuration | Generic | Current | `website_pricing_*` (global); `api/_lib/{websitePricing,websiteAddons}.ts` | Public product pricing and add-on configuration |
| C8 | Imports & Background Jobs | Generic | Current | `import_batches`, `import_rows`, `mapping_templates`, `jobs`, `job_items`; `src/services/importService.ts`, `api/_lib/jobs.ts` | Spreadsheet ingestion, mapping, batch history, extraction-job execution |
| C9 | Work Matching | Supporting | Current | `skill_profiles`, `work_posts`; `api/_lib/workMatching.ts` | Skill profiles and scored work posts |
| C10 | Innovation & Discovery | Supporting | **Proposed** | None. Would organize `evidence_sources`, `market_*`, `competitor_findings` | Idea lifecycle, research projects, problem validation |
| C11 | Solutions & Commercial | Supporting | **Proposed** | None. Would reference `opportunities` and companies | Solution evaluation and versioned client-facing commercial proposals |
| C12 | Workflow & Automation | Generic | **Partial** | Workflow foundation is implemented in draft PR #190; automation rules, timers and external side effects remain future work | Versioned workflow definitions, runtime instances, transitions, approvals, events, automation rules |
| C13 | Client Success | Supporting | **Candidate only** | None proven | Onboarding, support, renewal. Must not be created until C2/C3/C6 are proven insufficient |

## 2. Relationships

```mermaid
flowchart TD
  C1[C1 Platform Identity & Tenancy]
  C2[C2 CRM Core]
  C3[C3 Sales Engagement & Comms]
  C4[C4 Market Intelligence]
  C5[C5 AI Assistant]
  C6[C6 Social, Channels & Chatbot]
  C7[C7 Commercial Configuration]
  C8[C8 Imports & Background Jobs]
  C9[C9 Work Matching]
  C10[C10 Innovation & Discovery proposed]
  C11[C11 Solutions & Commercial proposed]
  C12[C12 Workflow & Automation proposed]

  C1 -->|shared kernel: workspace_id, identity| C2
  C1 -->|shared kernel| C3
  C1 -->|shared kernel| C4
  C1 -->|shared kernel| C6
  C2 -->|company/contact records consumed by| C3
  C3 -->|communication history read by| C2
  C4 -->|evidence and findings consumed by| C10
  C10 -->|validated problem handed to| C11
  C11 -->|commercial proposal references opportunity in| C2
  C2 -->|opportunity outcome informs| C11
  C5 -->|proposals applied only through validated commands into| C2
  C6 -->|inbound conversations may create activities/leads in| C2
  C8 -->|bulk data into| C2
  C12 -->|orchestrates commands across| C2
  C12 -->|orchestrates commands across| C10
  C12 -->|orchestrates commands across| C11
  C12 -->|dispatches notifications via| C3
```

### Relationship types

- **Shared kernel:** C1 supplies `workspace_id` and verified identity to every tenant-owned context. It is not a place for business rules.
- **Customer–supplier:** C10 (downstream) consumes evidence owned by C4 (upstream). C11 consumes validated problems from C10 and opportunities from C2. Contracts must be explicit commands/queries, not direct table writes across the boundary.
- **Conformist:** C6 and C3 adapt to provider contracts (Meta, Telegram, WhatsApp, Resend) behind internal interfaces; provider-specific logic must not leak into CRM screens.
- **Anti-corruption layer:** C5's assistant output enters C2 only through validated proposal commands (`proposalApply.ts`), never as raw SQL or generic writes.
- **Orchestration:** C12 coordinates domain commands and records execution history. It must never become the owner of Idea, Research, Solution, Opportunity or Client state.

## 3. Ownership rules that follow

1. **One writer per aggregate.** A context owns its tables; other contexts read through queries or request changes through commands.
2. **Workflow status is not domain status.** C12 records execution; C10/C11/C2 keep their own lifecycle fields.
3. **Evidence is owned by C4.** C10 references evidence; it does not copy untraceable claims into research conclusions.
4. **Assistant proposal is internal to C5.** C11's commercial proposal is a client-facing, versioned artifact; conversion is explicit and user-approved.
5. **Company remains the organization record.** C13, if ever justified, is a lifecycle over C2 records, not a duplicate company table.
6. **No context is created by a folder name alone.** A new context needs its own language, lifecycle, policy and owner, per `docs/agents/domain.md`.

## 4. Open questions

1. Does client-specific research require record-level access inside a workspace? Today there is no role or membership model (P0-F-11), so C10 cannot be shared safely across clients without one.
2. Should C10 and C11 be separate contexts or one "business development" context? The deciding evidence is lifecycle and ownership, not naming.
3. Which events does C12 consume, and through what durable mechanism (outbox vs direct call) for each context?
4. Is C13 real? It stays a candidate until the C2/C3/C6 capability trace proves a gap.
