# #19 — Backup, and a restore that was actually run

Part of #19. The backup and the proven restore are done; one step is open and it is named at the
bottom.

## The proof is the restore, not the policy

`bun run db:drill` (`scripts/backup-restore-drill.mjs`) dumps a database, restores it into a scratch
database, and then compares the two: a row count for every table in the `crm` schema, and a spot
check of real rows column by column. It reports each step's wall-clock time and the recovery point.

Run against **production** (Neon, `neondb`, 24 MB, PostgreSQL 18.7), restored into a scratch database
on the local server:

| Step | Result |
| --- | --- |
| Read the source | `neondb`, 24 MB, PostgreSQL 18.7 |
| Dump | 1.00 MiB custom format, **12.9 s** |
| Create the scratch database | ok |
| Restore | **347 ms**, `pg_session_jwt` skipped (a Neon extension the local server does not have) |
| Row counts | **69 tables, 7 843 rows, 0 mismatches** |
| Spot check | the three newest companies matched column by column (name, stage, `created_at`) |
| Recovery point | `2026-12-18T20:25:11.754Z` — the instant the dump was taken |

The scratch database was dropped and the dump deleted at the end. The committed report
(`docs/database/backup-restore-drill.json`) carries counts, timings and row ids, with company names redacted:
the drill compares them, the repository does not need them.

A restore of the production data, verified against the original, takes **under 15 seconds** end to
end for this database. That is the recovery time; the recovery point is the dump instant.

Extensions the target does not have are skipped **by name and reported**, because a restore that
pretends an extension landed would be a lie about what came back.

## Getting a client that can talk to the server

`pg_dump` refuses to dump a server newer than itself, and the box's system client is 14 while
production is 18 and the rig is 19. An unprivileged user can take a matching client from the PGDG
archive without root — `postgresql-client-19_*.deb`, extracted with `dpkg-deb -x`, no install. The
script looks in `PGBIN`, then the versioned directories, then `PATH`, and refuses to run when the
client is older than the source rather than producing a partial dump. (The `embedded-postgres`
tarballs, including the zonky Maven ones, ship only `initdb`, `pg_ctl` and `postgres` — no client
tools.)

## What is open

The issue asks for the restore to land in a **Neon scratch branch**, which is also the only route to
point-in-time recovery. That needs the Neon API (`POST /api/v2/projects/{project}/branches`), and
there is no usable Neon API key: the vault entry named "Neon API key" holds the literal text `Memo`
in its password field and has no username. Until a real key is saved, the drill restores into a
scratch database on whatever server `--target` points at, which is what the numbers above show.

The same script needs no change for the dump and the verification when the key arrives; the branch
create replaces the "create the scratch database" step, and point-in-time recovery becomes a
timestamp argument instead of "now".

`docs/database/backup-restore.md` carries the procedure, the numbers, the client note, and the operating
decisions that belong to the owner: retention and the recovery-point objective that follows from it,
who holds the credential, and the fact that a restore is not a rollback.
