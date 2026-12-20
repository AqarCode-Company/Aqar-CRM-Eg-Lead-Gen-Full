# Database Overview

- **Status:** Implemented
- **Audience:** Backend Engineers, DevOps

## Technology & Access Pattern

- **Engine:** PostgreSQL (Neon) via `pg`.
- **Access:** Strictly server-side through `api/_lib/`. The browser never connects directly to PostgreSQL.
- **Safety:** All SQL values are parameterized; table and column names are resolved through server-side allow-lists.

## Migrations (`db/migrations/`)

The repository uses versioned SQL migrations (`0000` through `0032`), each paired with a `.down.sql` rollback script:

- `0000_base_schema.sql` — Core CRM tables
- `0001_competitor_intelligence.sql` — Competitor intelligence module
- `0002`–`0005` — AI Assistant, providers, skills, and provider test tracking
- `0006`–`0010` — Field sources, campaigns, comms, ICP profiles, background jobs
- `0011`–`0013` — Social media service, data deletion, channels
- `0014`–`0024` — Template screens, demo flags/workspaces, chatbot service & transports, website pricing & addons, channel feeds, work matching, API rate limits, channel feed retries
- `0025`–`0029` — Workspace-qualified campaign/job foreign keys, social OAuth state persistence, and workspace-qualified social/channel/conversation/handoff foreign keys (`NOT VALID` where historical rows require audit)
- `0030` — Unique API-token hash index (refuses to build on historical duplicates) and the workspace foreign key on API rate-limit rows
- `0031` — Extends the rate-limit action vocabulary to the limited DB actions (limits are server-owned in `api/_lib/db.ts`)
- `0032` — Adds the `publishing` state the publisher already writes to the `social_posts` status CHECK

### Migration Commands

```bash
npm run db:migrate:dry   # Preview pending migrations
npm run db:migrate       # Apply pending migrations
npm run db:apply         # Apply base schema
npm run db:drill         # Run backup/restore verification drill
```

## Related Documentation

- [Backup & Restore](../backup-restore.md)
