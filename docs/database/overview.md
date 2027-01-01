# Database Overview

- **Status:** Implemented
- **Audience:** Backend Engineers, DevOps

## Technology & Access Pattern

- **Engine:** PostgreSQL (Neon) via `pg`.
- **Access:** Strictly server-side through `api/_lib/`. The browser never connects directly to PostgreSQL.
- **Safety:** All SQL values are parameterized; table and column names are resolved through server-side allow-lists.

## Migrations (`db/migrations/`)

The repository uses versioned SQL migrations (`0000` through `0093`), each paired with a `.down.sql` rollback script. Migration `0034` adds the Ideas domain, `0035` validates the API rate-limit workspace FK, `0036` adds the workflow foundation, `0037` tenant-qualifies competitor/evidence references, `0038` adds capability-specific evidence links, `0039` tenant-qualifies seeded constant ids, and `0040` adds the Solution Studio brief, requirements and risks tables, and `0041` adds the Delivery & Success project, milestone and deliverable tables, `0042` adds the Commercial Hub proposal table, `0043` stores the tax line a proposal was issued under, `0045` links a solution brief to the commercial proposal it produced, `0046` links a delivery project to the company and the opportunity that sold it and adds the qualification checklist, and `0047` adds the Solution Studio feature and delivery blueprint tables, and `0091` hashes outbound channel-feed tokens, while `0092` adds shared HMAC-based IP ingress buckets and `0093` enforces unique API token hashes:

- `0000_base_schema.sql` — Core CRM tables
- `0001_competitor_intelligence.sql` — Competitor intelligence module
- `0002`–`0005` — AI Assistant, providers, skills, and provider test tracking
- `0006`–`0010` — Field sources, campaigns, comms, ICP profiles, background jobs
- `0011`–`0013` — Social media service, data deletion, channels
- `0014`–`0024` — Template screens, demo flags/workspaces, chatbot service & transports, website pricing & addons, channel feeds, work matching, API rate limits, channel feed retries
- `0025`–`0029` — Workspace-qualified foreign keys on campaign, job, social and channel children, added `NOT VALID`
- `0030` — Validates those fifteen constraints once the historical rows were shown to satisfy them
- `0031` — Unique API-token hash index (refuses to build on historical duplicates) and the workspace foreign key on API rate-limit rows
- `0032` — Extends the rate-limit action vocabulary to the limited DB actions (limits are server-owned in `api/_lib/db.ts`)
- `0033` — Adds the `publishing` state the publisher already writes to the `social_posts` status CHECK
- `0034` — Adds the Ideas aggregate and workspace-scoped idea relations
- `0035` — Validates the `api_rate_limits` workspace foreign key `0031` staged as `NOT VALID`, refusing to run while an orphan row exists
- `0036` — Adds the tenant-qualified workflow definitions and runtime in a separate domain from CRM pipeline stages
- `0037_workspace_qualified_competitor_fks` — Adds tenant-qualified competitor and evidence references
- `0038_capability_evidence_links` — Adds capability-specific evidence links and backfills existing evidence
- `0039_tenant_seed_ids` — Rewrites workspaces seeded with shared constant ids, so each workspace owns `<workspace_id>_<seed_id>`
- `0040_solution_briefs` — Adds the Solution Studio brief, requirements and risk tables
- `0041_delivery_projects` — Adds the Delivery & Success project, milestone and deliverable tables
- `0042_commercial_proposals` — Adds the client-facing commercial proposal aggregate, its lifecycle and its revision chain
- `0043_proposal_vat_snapshot` — Stores the tax line a proposal was issued under, so a reprint shows the figures the client was given
- `0045_brief_proposal_link` — Adds the column, the workspace-qualified foreign key and the indexes that record which commercial proposal a solution brief produced
- `0046_delivery_project_links` — Links a delivery project to the company and the opportunity it is for, adds the qualification checklist, and makes a project a parent of the attachments the CRM already stores
- `0051_delivery_link_delete_action` — Deleting a linked company or opportunity clears the delivery project's link and keeps its workspace.
- `0052_delivery_onboarding_steps` — A checklist row has a kind, so client onboarding is a second list on the delivery project.
- `0053_research_projects` — Adds the research project, its items (objectives, questions, hypotheses, conclusions), findings with their cited sources, and hypothesis validations.
- `0054_delivery_project_one_per_opportunity` — One delivery project per won opportunity: a unique index on the workspace and opportunity. Where duplicates exist, the earliest project keeps the link and the later ones lose it.
- `0055_proposal_templates_and_client_links` — Adds proposal templates, which keep choices and no price, and the revocable, expiring link a client opens to decide an issued proposal. The link is stored as a hash.
- `0061_market_systems` — Adds the systems a market runs on, its dated changes and the pains found at a client, and files each pain and need under a market and a system.
- `0062_market_pricing` — Ties a competitor's price to the market system it is for, with its unit, the regular price an offer is cut from, the offer's last day and the exchange rate used; adds packages that bundle services for one market and dated offers, and records on a proposal the package and offer it was priced with.
- `0063_competitor_markets_and_brief_systems` — Records which markets a competitor works in, so the competitor screens follow the market chosen in the header, and the market system a solution brief builds.
- `0064_proposal_opportunity` — Links a commercial proposal to an opportunity for the same company.
- `0065_company_business_profile` — Adds structured discovery to existing companies.
- `0066_promotion_redemptions` — Records promotion usage at proposal issuance.
- `0067_commercial_partners` — Stores partner agreements and proposal attribution snapshots.
- `0068_proposal_collections` — Records manual net collections and refunds.
- `0069_commercial_documents` — Stores internal invoice and receipt snapshots.
- `0070_commercial_contracts` — Records contract versions and scope change decisions.
- `0071_change_billing` — Links approved changes and collections to separate invoices.
- `0072_project_costs` — Records project costs and full reversals in a tenant-qualified ledger.
- `0073_partner_settlements` — Records reserved, reviewed and paid partner commissions.
- `0050_commercial_catalog_approval` — Adds commercial catalog entries and internal proposal approval.
- `0049_solution_brief_versions` — Stores immutable brief versions and alternatives.
- `0048_blueprint_step_order` — Makes step positions deferrable for atomic swaps.
- `0047_solution_features_and_blueprint` — Adds the solution feature, the one delivery blueprint per brief and its ordered steps, with the handoff link to a delivery project


### Migration Commands

```bash
pnpm run db:migrate:dry   # Preview pending migrations
pnpm run db:migrate       # Apply pending migrations
pnpm run db:apply         # Apply base schema
pnpm run db:drill         # Run backup/restore verification drill
```

## Related Documentation

Migration `0082` adds native commercial catalog prices and ordered proposal-to-catalog links.
Existing website-price references remain valid. Its rollback refuses to remove native entries or links.

Migration `0083` records the delivered project that originated an expansion opportunity. Existing opportunities remain unlinked.

Migration `0084` allows a project to select an accepted proposal from its own opportunity. Existing projects remain unselected.

- [Backup & Restore](./backup-restore.md)
