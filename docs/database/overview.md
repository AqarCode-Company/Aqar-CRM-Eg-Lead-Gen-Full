# Database Overview

- **Status:** Implemented
- **Audience:** Backend Engineers, DevOps

## Technology & Access Pattern

- **Engine:** PostgreSQL (Neon) via `pg`.
- **Access:** Strictly server-side through `api/_lib/`. The browser never connects directly to PostgreSQL.
- **Safety:** All SQL values are parameterized; table and column names are resolved through server-side allow-lists.

## Migrations (`db/migrations/`)

The repository uses versioned SQL migrations (`0000` through `0044`), each paired with a `.down.sql` rollback script. Migration `0034` adds the Ideas domain, `0035` validates the API rate-limit workspace FK, `0036` adds the workflow foundation, `0037` tenant-qualifies competitor/evidence references, `0038` adds capability-specific evidence links, `0039` tenant-qualifies seeded constant ids, and `0040` adds the Solution Studio brief, requirements and risks tables, and `0041` adds the Delivery & Success project, milestone and deliverable tables, `0042` adds the Commercial Hub proposal table, and `0044` stores the tax line a proposal was issued under:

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
- `0044_idea_evaluation_attachments` — Adds the idea evaluation (three criteria, the sector they were scored against, who scored them) and lets an attachment belong to an idea, with the object key it is stored under and the index the per-record audit read needs


### Migration Commands

```bash
npm run db:migrate:dry   # Preview pending migrations
npm run db:migrate       # Apply pending migrations
npm run db:apply         # Apply base schema
npm run db:drill         # Run backup/restore verification drill
```

## Related Documentation

- [Backup & Restore](./backup-restore.md)
