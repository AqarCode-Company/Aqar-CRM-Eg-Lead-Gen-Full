# Security Policy

AqarCode CRM is a bilingual B2B CRM: a React client, an Express and Vercel API layer, and PostgreSQL accessed exclusively from the server. Customer records sit behind Firebase Authentication and a strict per-workspace boundary — findings that cross that boundary matter most.

---

## Scope

| In Scope | Out of Scope |
|---|---|
| Authentication & server-side Firebase ID-token verification | Findings requiring a compromised maintainer, Firebase, Neon, Vercel, or Meta account |
| Workspace isolation (read, write, link, delete, FK, import, export) | Scanner output with no demonstrated effect or abuse path |
| `api/` routes & `api/_lib/` handlers (authorization, rate limiting) | Missing hardening with no realistic exploitation path |
| Webhook verification (Meta, Resend, Telegram) & cron/feed routes | — |
| Secrets: sealed provider keys, API tokens, encryption keys | — |
| Spreadsheet proxy, social publishing & AI assistant calls (URL/prompt influence) | — |
| CI workflows and scripts that hold tokens or touch a database | — |

If you are unsure whether something is in scope, report it anyway and describe the potential impact.

---

## Supported Versions

There is no versioned release line. The application deploys from `main`, fixes land on `main`, and the schema advances only through `db/migrations/`. Report against the current `main` commit and include the SHA you tested.

---

## Reporting a Vulnerability

> [!CAUTION]
> **Do not open a public issue** with reproduction steps, payloads, or exploit details.

1. Use GitHub's **Security &rarr; Report a vulnerability** tab to open a private advisory visible only to the maintainer.
2. Otherwise email **m.ssaid356@gmail.com** with `security` in the subject line (same contact published in [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)).

### What to Include

- What an unauthorized caller can do and what they gain from it.
- The affected route, action, file, or workflow.
- Step-by-step reproduction instructions and the exact commit SHA tested.
- Whether you touched production (if so, stop immediately and state what occurred).

> [!NOTE]
> Never test against production data, real customer workspaces, or another person's account. Use `scripts/rig-up.sh` for a disposable PostgreSQL database, Firebase Auth emulator, and seeded workspace.

---

## Response Process

Reports are acknowledged, reproduced, and assessed; fixes land on `main` with a regression test wherever possible. Let us know how you wish to be credited. There is no bug bounty or published SLA — this is a small project, so fixes may take longer than a commercial program.

---

## Exposed Secrets

If you discover a credential in the repository, commit history, logs, or build artifacts, report it privately and do not use it. Rotation belongs to the maintainer; any exposed credential is treated as burned.

---

## Security Architecture References

- [docs/security/overview.md](docs/security/overview.md) — Authentication, workspace isolation, rate limiting, and secret handling.
- [docs/security/action-level-authorization-matrix.md](docs/security/action-level-authorization-matrix.md) — Per-action authorization requirements.
- [docs/security/backend-referential-integrity-audit.md](docs/security/backend-referential-integrity-audit.md) — Composite keys and single-workspace integrity.
- [AGENTS.md](AGENTS.md) — Non-negotiable engineering invariants.
