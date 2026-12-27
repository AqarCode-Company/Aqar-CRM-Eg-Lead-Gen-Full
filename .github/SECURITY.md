# Security Policy

## What this repository is

AqarCode CRM is a bilingual CRM: a React client, an Express and Vercel API layer, and PostgreSQL
reached only from the server. Customer records live behind Firebase authentication and a workspace
boundary, so the findings that matter most are the ones that cross that boundary.

In scope:

- authentication and session handling, including how Firebase ID tokens are verified server-side;
- workspace isolation: any way to read, write, link or delete a record that belongs to another
  workspace, including through a foreign key, an import, a generic write or an export;
- the API surface under `api/` and the shared handlers in `api/_lib/`, including authorization per
  action and rate limiting;
- webhook verification (Meta, Resend, Telegram) and the cron and feed routes;
- secrets: sealed provider keys, API tokens, the encryption key, and anything that would expose one;
- the spreadsheet proxy, the social publishing path and the assistant's provider calls, where a
  caller can influence a URL or a prompt;
- the CI workflows and scripts that touch a database or hold a token.

Out of scope: a finding that requires a compromised maintainer, Firebase, Neon, Vercel or Meta
account; a scanner result with no demonstrated effect; and missing hardening with no path to abuse.
If you are unsure, report it anyway and say what you think the impact is.

## Supported versions

There is no versioned release line to support. The application deploys from `main`, fixes land on
`main`, and the database schema moves forward only through the migrations in `db/migrations`. Report
against the current `main` and say which commit you tested.

## Reporting a vulnerability

Please do not open a public issue with reproduction steps, a payload, or an exploit description.

- If the repository's Security tab offers **Report a vulnerability**, use it. That opens a private
  advisory that only the maintainer can read.
- Otherwise email **m.ssaid356@gmail.com** with `security` in the subject. This is the same address the
  project publishes for conduct reports in [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

A useful report says:

- what you can do that you should not be able to do, and what an attacker gains from it;
- the route, action, file or workflow involved;
- the steps to reproduce, and the commit you ran them against;
- whether you tried it against production. If you did, stop there and say so.

Do not test against production data, a real customer workspace, or another person's account. The
local rig (`scripts/rig-up.sh`) gives you a disposable database, an auth emulator and a seeded
workspace, which is enough for almost everything.

## What happens next

The report is acknowledged, reproduced and assessed, and a fix lands on `main` with a test where one
can be written. If you want credit in the commit or the release notes, say how you would like to be
named. There is no bug bounty and no published response time; this is a small project and the honest
answer is that a fix may take longer than a commercial programme's.

## Secrets

If you find a credential in the repository, in a commit, in a log or in a build artifact, report it the
same way and do not use it. Rotation belongs to the maintainer; a credential that has been exposed is
treated as burned even if it looks unused.

## Where the security design is written down

- [docs/security/overview.md](../docs/security/overview.md): authentication, workspace isolation, rate
  limiting and secret handling.
- [docs/security/action-level-authorization-matrix.md](../docs/security/action-level-authorization-matrix.md):
  what each API action requires.
- [docs/security/backend-referential-integrity-audit.md](../docs/security/backend-referential-integrity-audit.md):
  how relationships are kept inside one workspace.
- [AGENTS.md](../AGENTS.md): the invariants a change has to keep.
