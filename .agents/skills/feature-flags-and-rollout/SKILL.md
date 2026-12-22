---
name: feature-flags-and-rollout
description: Ship a risky change in Aqar CRM behind a flag that has an owner and an expiry - the table row this repository uses, the server-side read with its safe default, the workspace-scoped rollout that reaches one tenant first, and the rule that a flag on for a month is dead code.
---
# Feature flags and rollout

## Purpose and scope

Owns how a risky change reaches production without reaching every workspace at once: the flag
mechanism, where the flag's owner and expiry live, how it is read on the server, the order in which
workspaces are exposed, and when the flag and its dead branch are deleted. It does not own the
release pipeline (`devops-vercel`), the change being flagged (`application-architecture` for where it
lives), or the authorization it must not replace (`tenant-boundaries`).

## When to activate

- A change that can break a workspace, a payment path, an external provider call, a migration's
  behaviour, or a screen a client uses daily.
- Adding, reading, changing or deleting a flag.
- A rollout question: "who sees this first", "how do we turn it off", "is this still needed".
- An incident where the answer is "turn it off" rather than "roll back the deploy".

Not for: a change that is safe to ship to everyone at once. A flag on a two-line copy fix is the same
cost as a flag on a rewrite, and it is the one that gets forgotten.

## Required investigation

1. Read the code path the change touches, and decide whether the flag guards data, money or an
   external side effect. If it does, the flag is server-evaluated and its default is the safe state.
2. Read `crm.assistant_settings.enabled` and `getAssistantSettings` in `api/_lib/assistant.ts`. It is
   the one runtime toggle that exists today: a column per workspace, read on the server, defaulting to
   on when the row is absent (`settings?.enabled ?? true`), and the chat is refused when it is off.
   That is the shape this skill generalizes.
3. Read `.github/PULL_REQUEST_TEMPLATE.md`. It already asks for "Rollout or feature flag: N/A or
   describe"; the flag record below is what that line should point at.
4. Check `db/migrations` for an existing flag table. There is none as of `0036_workflow_foundation.sql`,
   so a flag needs the new-table gate in `database-schema-design` first.
5. Check whether the workspace you plan to expose first is writable: `crm.workspaces.is_demo` is
   read-only (`assertWritableWorkspace`), so a demo workspace cannot be the first real user of a write
   path.

## Engineering principles

- **A flag is a temporary change with a name, an owner and an end date.** Anything else is a fork.
- **The default is the safe state, not the convenient one.** If the flag cannot be read, the code
  behaves as if the change is off.
- **A flag is not authorization.** It decides who sees a feature; it never decides what a workspace may
  read or write. `tenant-boundaries` owns that, and a flag check is not a substitute for the workspace
  predicate.
- **Server-evaluated for anything that matters.** A flag read in the browser is a hint; the server
  re-checks it before the effect.
- **One workspace first, then a cohort, then everyone, each with an exit criterion.** A rollout without
  a stop condition is a release with extra steps.
- **A flag on for a month is dead code.** The off-branch stops being exercised, so the flag protects
  nothing and the branch rots.

## Current state, dated 2026-12-22

| Thing | State |
| --- | --- |
| A flag system | **None.** No table, no provider, no helper. The only runtime toggle is `crm.assistant_settings.enabled`, a kill switch for the assistant |
| A deploy-time toggle | Environment variables exist (`.env.example`), and they are read at build or start, so changing one is a deployment, not a switch an incident can flip |
| What the process asks for | The PR template asks for a rollout or feature-flag line, and nothing enforces it |
| Where a flag would live | `crm.feature_flags`, proposed below. The alternative, a hosted flag service behind the OpenFeature API, is a vendor and a network dependency this repository does not need for one table |

## Implementation guidelines

### The mechanism: a workspace-scoped row in Postgres

Chosen because the repository already evaluates workspace-scoped settings from the database (the
assistant kill switch), because a row can be flipped without a deploy, and because the same predicate
that makes every other query tenant-safe makes the flag read tenant-safe.

```sql
-- proposed: needs the new-table gate (database-schema-design), tenant review, and a migration number
create table crm.feature_flags (
  flag_key     text not null check (flag_key ~ '^[a-z0-9][a-z0-9-]{2,63}$'),
  workspace_id text references crm.workspaces(id) on delete cascade,  -- null = every workspace
  enabled      boolean not null default false,
  kind         text not null check (kind in ('release','experiment','kill_switch')),
  owner        text not null check (length(btrim(owner)) > 0),
  expires_on   date,
  note         text not null default '',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint feature_flags_expiry_required
    check (kind = 'kill_switch' or expires_on is not null),
  -- workspace_id is nullable, so the key is a unique constraint, not a primary key.
  -- `nulls not distinct` needs PostgreSQL 15 or newer; the host runs 18.
  unique nulls not distinct (flag_key, workspace_id)
);
```

Three things are deliberate. `workspace_id` is nullable so one row can switch a kill switch for every
workspace. The check constraint refuses a release flag or an experiment with no expiry: the database
enforces the rule that a written process forgets. And `owner` is a required column, so a flag with
nobody's name on it cannot be inserted.

### The three kinds, and what each owes

| Kind | Lifetime | Default when unreadable | What it owes | Removal |
| --- | --- | --- | --- | --- |
| `release` | Days to weeks; expiry at most 30 days out | Off | A named owner, an expiry, a rollout plan, a rollback that is flipping the row | Delete the row and the off-branch in the PR that would have expired it |
| `experiment` | One measurement window | Off | A hypothesis, the metric that decides it, the date the decision is taken, the population | Delete the row and the losing branch when the decision is recorded |
| `kill_switch` | Permanent | **On** | The trigger that flips it, who may flip it, and what the user sees when it is off | Never expired; reviewed with its owner, and the row stays |

A kill switch is not a release flag with a long expiry. It exists so an incident has a lever that does
not need a deploy, and it defaults to on, because a database blip must not disable a working feature.

### The server-side read, with its safe default

One helper, one place, no flag reads scattered through handlers:

```ts
// api/_lib/flags.ts (proposed)
export type FlagKey = 'payments-checkout' | 'assistant-kill-switch';  // extend as flags are added

export async function flagEnabled(workspaceId: string, key: FlagKey, fallback: boolean): Promise<boolean> {
  try {
    const { rows } = await getDbPool().query<{ enabled: boolean }>(
      `select enabled from crm.feature_flags
        where flag_key = $1 and (workspace_id = $2 or workspace_id is null)
          and (expires_on is null or expires_on >= current_date)
        order by workspace_id nulls last
        limit 1`,
      [key, workspaceId],
    );
    return rows[0]?.enabled ?? fallback;
  } catch {
    return fallback; // a flag read never fails a request; the fallback is the safe state
  }
}
```

- The workspace row wins over the global row (`order by workspace_id nulls last`), so one tenant can be
  ahead or behind everyone.
- An expired row is ignored rather than honoured: expiry is a real end, not a reminder.
- `fallback` is passed by the caller and must be the safe state for that flag: `false` for a release
  flag or an experiment, `true` for a kill switch. A helper with a hard-coded default is how a money
  path fails open.
- On the client, a flag may change presentation only. Anything that guards data, money or an external
  call is re-checked on the server before the effect, and the server's answer wins.

### Recording the owner and the expiry in the same place as the flag

The row is the record. Nothing in a PR body, a wiki page or a chat thread counts, because those are not
read at runtime and cannot be queried:

```sql
insert into crm.feature_flags (flag_key, workspace_id, enabled, kind, owner, expires_on, note)
values ('payments-checkout', $1, true, 'release', 'mostafa', current_date + 21, 'first workspace: owner account')
on conflict (flag_key, workspace_id) do update
  set enabled = excluded.enabled, updated_at = now();
```

The two queries an agent runs before touching a flag, and the one a review runs on every PR that
mentions a flag:

```sql
-- what has expired and is now dead code
select flag_key, owner, kind, expires_on
  from crm.feature_flags
 where kind <> 'kill_switch' and expires_on < current_date
 order by expires_on;

-- what is on for everyone, and since when (a month on for all workspaces = delete it)
select flag_key,
       count(*) filter (where enabled) as enabled_rows,
       min(updated_at) filter (where enabled) as enabled_since,
       (select count(*) from crm.workspaces) as workspaces
  from crm.feature_flags
 where workspace_id is not null
 group by flag_key;
```

### Rolling a risky change to one workspace first

1. **Merge with the flag off, and deploy.** The code is in production and nobody's behaviour changed.
   Verify the flag reads `false` for a workspace with no row.
2. **Pick the first workspace.** The owner's own workspace, because it holds real data and the person
   who will notice is the person who asked for the change. Not `is_demo`, which refuses writes.
3. **Turn it on for that workspace only**, with the insert above, an expiry at most 21 days out, and a
   note naming the rollout.
4. **State the exit criterion before turning it on**, and write it in the PR: for example "no new
   error class in `crm_api_requests_total` for 48 hours, one full run of the daily schedule, and the
   owner has used the screen twice". A criterion that cannot be checked from a metric, a row or a
   person's word is not a criterion.
5. **Widen by cohort, not by accident.** A cohort is a list of workspace ids in a migration-free
   statement, or the global row, never "everyone because it was easier".
6. **Watch what the change can break.** `crm_api_requests_total`, `crm_db_errors_total`, the alert
   rules in `ops/alerts.json`, and the job's own outcome if the change touches one (`observability`).
7. **Close it out.** At the exit criterion, either widen or remove. At the expiry date, remove: the row
   and the off-branch, in one PR, with the dead code deleted rather than left behind the flag.

Rolling back is flipping the row for the affected workspaces, and it must not need a deploy. If
rolling back needs a deploy, the change is not behind a flag, whatever the row says.

### The month rule

> A release flag or an experiment that has been on for every workspace for a month is dead code, not a
> safety net.

Why a month and not a quarter: the daily schedules in this repository run 30 times in that window, a
monthly business cycle has completed, and the off-branch has not executed once. From then on the flag
provides no protection, because nobody has tested the branch it would fall back to, and it costs every
future reader a decision. Delete the flag, delete the branch, and keep the history in the PR.

The exception is the kill switch, which is not a release flag: it stays because its whole purpose is to
be there on the day nothing else works. It still has an owner and a documented trigger, and it is
reviewed rather than expired.

## Anti-patterns

- A flag with no owner, or an owner who is a lane rather than a person.
- A release flag with no expiry, which is a fork with a nice name.
- A flag whose default is "on" because the new path was easier to test.
- A client-side flag guarding a write, a payment or a provider call.
- A flag used as authorization, so a workspace sees data it should not.
- Two flags for one change, or a flag wrapping another flag.
- Widening to everyone because the first workspace looked fine for an hour.
- Leaving the off-branch in place after the flag is removed, or leaving the flag after the branch is
  gone.
- A rollback that needs a deployment.
- An environment variable presented as a kill switch.

## Security considerations

- A flag is not a permission. Every flag-guarded handler still derives the workspace from the verified
  identity and still carries the workspace predicate (`tenant-boundaries`).
- A flag read must never throw into the request path; a broken flag table is not an outage, and the
  fallback is the safe state. The one place this is inverted is a kill switch, whose fallback is on.
- Flag keys are not secrets and flag rows are not configuration storage. A provider key, a URL or a
  timeout is configuration, per environment, not a flag.
- A flag that hides a security control (rate limiting, signature verification, an audit row) is a
  finding, not a rollout.
- The table is per-workspace data. A query that lists flags for every workspace returns other tenants'
  identifiers; keep it to the owner's tooling, not to a screen a workspace user can reach.

## Testing and validation

| Claim | Evidence |
| --- | --- |
| The default is the safe state | With no row and with a failing query, the guarded path behaves as off (and as on for a kill switch) |
| One workspace is ahead, the rest are not | Two workspace ids, one row, assert the difference on the server path |
| The global row is overridden by the workspace row | A global `false` with a workspace `true`, and the reverse |
| An expired flag is ignored | A row with `expires_on` yesterday, assert the fallback is used |
| The constraint holds | Insert a `release` row with no expiry and assert the database refuses |
| The flag is gone after removal | After the cleanup PR, no code reads the key and the row is deleted |

Run `pnpm run test` and `pnpm run typecheck`; for the table, `pnpm run db:migrate:dry`. A flag whose
effect is only visible in the browser is verified in the browser as well, and the report says which
half was verified where.

## Definition of done

- [ ] The flag's kind is one of the three, and the kind matches how it is used.
- [ ] The row carries an owner who is a person, and an expiry unless it is a kill switch.
- [ ] The read goes through one server helper, and the fallback passed in is the safe state.
- [ ] The first workspace is named, writable, and not the demo workspace.
- [ ] The exit criterion and the rollback are written before the flag is turned on, and neither needs
      a deploy.
- [ ] The widening is by named cohort, not by accident.
- [ ] At the expiry, the row and the off-branch are deleted together, or the decision to keep it is
      recorded as a kill switch.
- [ ] The flag is not used as authorization anywhere.

## External references

Opened 2026-12-22. The specification is cited for the semantics this helper copies; no vendor is
adopted.

- [OpenFeature specification](https://openfeature.dev/specification/): conformance is defined by the
  normative `MUST` sections, and the evaluation API is provider-independent. Read to confirm that a
  project can implement the evaluation contract itself; it changed nothing, because this repository
  needs one table, not an SDK.
- [OpenFeature glossary](https://openfeature.dev/specification/glossary/): a feature flag is "a
  mechanism that allows an Application Author to define alternative codepaths within a deployed piece
  of software, which are conditionally executed at runtime, based on a rule set", with a flag key, a
  variant, a targeting key and a rule. Source of the vocabulary used above, and of the distinction
  between the flag and its targeting.
- Vercel, [Environment variables](https://vercel.com/docs/environment-variables): "After changing a
  variable, redeploy your project in the affected environment. Existing deployments keep their
  original values, even when a function reads the variable at runtime." Source of the rule that an
  environment variable is configuration, not a switch an incident can flip.
- [OpenFeature flag evaluation API](https://openfeature.dev/specification/sections/flag-evaluation/):
  a typed evaluation takes a **required** default value; with no provider the "No-op provider" returns
  that default; client creation "MUST NOT throw"; a type mismatch returns the default. Source of the
  rule that the default is the safe state and that a flag read never fails the request.

## Related skills

`devops-vercel` for the deploy and the environment the flag is read in, `observability` for the
signals that decide the exit criterion, `tenant-boundaries` because a flag is never authorization,
`database-schema-design` for the table's gate, `database-migrations` for the migration that adds it,
`decision-records` when a flag's removal settles something the owner should see.
