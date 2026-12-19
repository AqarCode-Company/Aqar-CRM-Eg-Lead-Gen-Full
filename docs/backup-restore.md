# Backup and restore

The policy is not the proof. The restore is.

`scripts/backup-restore-drill.mjs` dumps a database, restores it into a scratch database, and then
compares the two: a row count for every table in the `crm` schema, and a spot check of real rows
column by column. It prints the wall-clock time of each step and the recovery point, which is the
moment the dump was taken.

```bash
bun run db:drill --source "$DATABASE_URL" --target "$SCRATCH_SERVER_URL"
# keep the scratch database and the dump for inspection:
bun run db:drill --source ... --target ... --keep --keep-dump
```

Nothing in it writes to the source. The dump holds real customer data, so it is deleted at the end
unless you ask for it to be kept.

## The drill that was run

Against the production database (`Neon aqar-crm`, host `ep-dark-bread-bda1lab7-pooler`, database
`neondb`), restored into a scratch database on a local PostgreSQL 19 server:

| Step | Result |
| --- | --- |
| Read the source | `neondb`, 24 MB, PostgreSQL 18.7 |
| Dump | 1.00 MiB custom format, **12.9 s** |
| Create the scratch database | ok |
| Restore | **347 ms**, skipped `pg_session_jwt` (a Neon extension the local server does not have) |
| Row counts | **69 tables, 7 843 rows, 0 mismatches** |
| Spot check | the three newest companies matched column by column (name, stage, `created_at`) |
| Recovery point | `2026-12-18T20:25:11.754Z` — the instant the dump was taken |

The scratch database was dropped and the dump deleted at the end of the run.

What that buys: a real backup of the production data was restored and verified in **under 15 seconds
end to end**, and the verification is a comparison against the original rather than a count of tables
created. The recovery point is the dump instant; the recovery *time* for a database this size is
seconds, not hours.

## What is not proven yet, and why

The issue asks for the restore to land in a **Neon scratch branch**, which is also the only route to
point-in-time recovery (Neon keeps a WAL history per branch and can restore to a timestamp). That
needs the Neon API (`POST /api/v2/projects/{project}/branches`), and there is no usable Neon API key
in the vault: the entry named "Neon API key" holds the literal text `Memo` in its password field and
has no username. Until a real key is saved, the drill restores into a scratch database on whatever
server `--target` points at, which is what the numbers above show.

When the key exists, the same script needs no change for the dump and the verification; the branch
creation becomes the step that replaces "create the scratch database", and point-in-time recovery
becomes a timestamp argument instead of "now".

## Getting a `pg_dump` that matches the server

`pg_dump` refuses to dump a server newer than itself, and the box's system client is 14 while
production is 18 and the rig is 19. An unprivileged user can get a matching client from the PGDG
archive without root:

```bash
curl -sLO https://apt.postgresql.org/pub/repos/apt/pool/main/p/postgresql-19/postgresql-client-19_19.0-2.pgdg22.04+1_amd64.deb
mkdir -p /tmp/pg19c && dpkg-deb -x postgresql-client-19_*.deb /tmp/pg19c
export PGBIN=/tmp/pg19c/usr/lib/postgresql/19/bin
```

The script looks in `PGBIN` first, then the versioned directories this box has, then `PATH`, and
refuses to run when the client is older than the source server rather than producing a partial dump.

## Operating it

- **Owner:** the database owner (the Neon account holder). Nobody else can create a branch or read a
  backup.
- **Frequency:** Neon takes continuous backups on its own; the drill above is what proves they can be
  used. Run the drill monthly, and after any migration that touches a large table.
- **Retention:** set by the Neon plan. Record it in the runbook when the plan is chosen, together
  with the recovery-point objective it implies (a daily backup means up to 24 hours of loss; Neon's
  point-in-time history is what shortens that).
- **Access:** the connection string lives in the vault, never in the repository or a log. The drill
  prints counts and one row identifier per spot check, never a full row and never the URL.
- **A restore is not a rollback.** Restoring production from a backup discards everything written
  after the recovery point. It is the last resort, and the decision is the owner's.
