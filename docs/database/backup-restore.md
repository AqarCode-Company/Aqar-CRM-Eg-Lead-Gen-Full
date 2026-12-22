# Backup and restore

The policy is not the proof. The restore is.

`scripts/backup-restore-drill.mjs` dumps a database, restores it into a scratch database on a
separate server, and then compares the two: a row count for every table in the `crm` schema, and a
spot check of real rows column by column. It prints the wall-clock time of each step and the
recovery point, which is the moment the dump was taken.

## The restore target has to be empty

A Neon branch is created from its parent and starts with the parent's data, so a restore into a
branch can report matching counts without a restore ever happening. The drill therefore restores into
a database on a server that holds none of the source's data. For the run below that was a PostgreSQL
19 cluster created with `initdb` for the drill: before the run it held only `postgres`, `template0`
and `template1`, and it was deleted afterwards.

```bash
pnpm run db:drill --source "$DATABASE_URL" --target "$SCRATCH_SERVER_URL"
# keep the scratch database and the dump for inspection:
pnpm run db:drill --source ... --target ... --keep --keep-dump
```

Nothing in it writes to the source. The dump holds real customer data, so it is deleted at the end
unless you ask for it to be kept.

## The drill that was run

Against the production database (`Neon aqar-crm`, project `young-union-88563047`, branch
`production`, the project's only endpoint `ep-dark-bread-bda1lab7`, database `neondb`), restored into
a scratch database on an empty local PostgreSQL 19.0 cluster:

| Step | Result |
| --- | --- |
| Read the source | `neondb`, 25 MB, PostgreSQL 18.7 |
| Dump | 1.03 MiB custom format, **9.4 s** |
| Create the scratch database | ok, on a cluster created with `initdb` for the drill |
| Restore | **348 ms**, skipped `pg_session_jwt` (a Neon extension the local server does not have) |
| Row counts | **78 tables, 7 868 rows, 0 mismatches** |
| Spot check | the three newest companies matched column by column (name, stage, `created_at`) |
| Recovery point | `2026-12-19T09:23:55.357Z`, the instant the dump was taken |

An independent read-only pass over both schemas confirmed the same result: 87 tables on both sides,
7 869 rows each (`crm` 7 868 and `neon_auth` 1), every row compared by content with no count, content
or column differences, and the same 25-row migration ledger on both sides, newest
`0024_channel_feed_retries`. `docs/database/backup-restore-drill.json` is the run's per-table record, with row
values redacted.

The scratch database was dropped, the dump was deleted, and the cluster the scratch database lived on
was deleted at the end of the run.

What that buys: a real backup of the production data was restored and verified in **under 15 seconds
end to end**, and the verification is a comparison against the original rather than a count of tables
created. The recovery point is the dump instant; the recovery *time* for a database this size is
seconds, not hours.

## What is not proven yet, and why

Point-in-time recovery to an arbitrary timestamp is not exercised by this drill. Neon keeps a WAL
history per branch and can restore to a timestamp, but that is a separate operation from the dump and
restore above (the console's restore, or `POST /api/v2/projects/{project}/branches` with a
`point_in_time` restore), and it needs a Neon API key rather than a connection string. Until a drill
covers it, the achievable recovery point is the **backup cadence**: the moment of the last good dump.
Everything written after the recovery point is lost when that dump is restored, so the recovery-point
objective is "since the last dump", not zero.

The one extension a plain PostgreSQL server cannot carry (`pg_session_jwt`) is skipped by name rather
than faked, so anything that depends on it is not proven by the restore.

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

The scratch server for the drill came from the same archive (`postgresql-19` and `libpq5`), unpacked
the same way, with `liburing2` from the Ubuntu archive, and `initdb -L` pointed at the unpacked
`share/postgresql/19` so the server runs without root.

## Operating it

- **Owner:** the database owner (the Neon account holder). Nobody else can read a backup or restore
  one.
- **Frequency:** Neon takes continuous backups on its own; the drill above is what proves they can be
  used. Run the drill monthly, and after any migration that touches a large table.
- **Retention:** set by the Neon plan. Record it in the runbook when the plan is chosen, together
  with the recovery-point objective it implies (a daily backup means up to 24 hours of loss; Neon's
  point-in-time history is what shortens that).
- **Access:** the connection string lives in the vault, never in the repository or a log. The drill
  prints counts and one row identifier per spot check, never a full row and never the URL.
- **A restore is not a rollback.** Restoring production from a backup discards everything written
  after the recovery point. It is the last resort, and the decision is the owner's.
