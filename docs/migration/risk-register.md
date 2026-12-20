# Migration Risk Register

- **Inspected ref:** `main` @ `2c77acb219a660aea22fa76d1b896aa0d2052818`
- **Status:** open risks for the #200 mission. Severity is about *feature loss, data loss or security*, not effort.
- **Rule:** a risk marked **STOP** is a mission stop condition (section 16 of the mission) if it is still open when the affected phase starts.

## Product and parity risks

| ID | Risk | Severity | Evidence | Mitigation | Phase |
|---|---|---|---|---|---|
| R-01 | Bun → pnpm migration breaks install, audit or CI | High | `bun.lock`; `bun audit` in `package.json`; `bun install --frozen-lockfile` in `docs/development/setup.md` and `ci.yml`; SheetJS pulled from `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` | migrate lockfile and every `bun` reference in one reviewed change; keep the SheetJS tarball and pin its integrity; prove `pnpm install --frozen-lockfile` on a clean runner before removing anything | 1 (#202) |
| R-02 | Vite SPA → Next.js App Router loses routing behaviour | High | routing is hand-rolled in `src/App.tsx`; `vercel.json` rewrites every non-`api` path to `index.html`; public pages are separate `index.html` files | map every URL in [route-inventory.md](route-inventory.md) to a real route; keep the legacy app deployable until the mapped app passes its parity checklist | 2 (#203) |
| R-03 | Server-side rendering needs data access the client transport cannot provide | High | `pgClient` sends a browser Firebase ID token; every read happens client-side after `ensureWorkspaceAndSeed` | treat server-rendered business data as a **new capability** with its own credential design; do not silently turn server components into privileged readers | 2–5 |
| R-04 | A screen is dropped because the file-system router has nothing to map it to | High | competitor sub-workspaces and social panels are component state, not URLs | give each one an explicit URL or an explicit in-app state decision before extraction; record it in the parity matrix | 3–7 |
| R-05 | A shared package is duplicated per app | Medium | `PageHeader`, `pgClient`, `I18nProvider` are used everywhere today | one package per capability; a fork is a review blocker; automated boundary check in phase 2 | 2+ |
| R-06 | A proposed capability is reported as delivered | High | Solution Studio, Commercial Hub, Delivery & Success and the research-project lifecycle have **no** implementation | keep the `Proposed` label in every document and PR body; no screen ships without an implementation and a test | all |

## Data and domain risks

| ID | Risk | Severity | Evidence | Mitigation | Phase |
|---|---|---|---|---|---|
| R-07 | Cross-app writes bypass domain ownership | High | conversion paths already exist inside one app (`idea-convert`, finding → company); the split turns them into cross-app calls | define the four commands in [app-ownership-matrix.md](app-ownership-matrix.md) before extraction; no direct table writes across domains | 3–7 |
| R-08 | A new app invents a duplicate client/organization or proposal entity | High | the mission forbids a duplicate Client/Customer table and says website pricing and assistant proposals are not commercial proposals | enforce the canonical registry; `CommercialProposal` is a new reviewed aggregate, not an alias | 4 |
| R-09 | Schema change lands before the domain review | **STOP** | the mission requires ownership, lifecycle, authorization and migration review first | no migration in phases 0–5 without a reviewed aggregate; migrations 0034 and 0036 show the review pattern to follow | 4+ |
| R-10 | Authorization weakens when apps split | High | per-action authorization branches are not fully recorded ([security/action-level-authorization-matrix.md](../security/action-level-authorization-matrix.md)); UI filtering is not authorization | complete the action-level matrix before any app exposes an action to a new surface; negative tenant tests per app | 2–7 |
| R-11 | `PRICING_ADMIN_UIDS` is the only gate on pricing administration | Medium | server allow-list by Firebase UID; empty list grants nobody | keep the check server-side, add a permission-based gate only through a reviewed decision | 4 |
| R-12 | Legacy Firestore artefacts confuse the runtime picture | Low | `firestore.rules` is still linted; `firebase.json`, `scripts/migrate-firestore.mjs`, `scripts/dump-firestore.py` remain | classify each as historical, tooling or live before removing anything; the lint job must keep a target | 1–2 |

## Documentation and evidence risks

| ID | Risk | Severity | Evidence | Mitigation | Phase |
|---|---|---|---|---|---|
| R-13 | The API catalogue undercounts the real surface | High | `DB_ACTIONS` has **143** actions; [api-action-catalogue-and-authorization.md](../architecture/api-action-catalogue-and-authorization.md) documents **124**; the 19 missing are the 5 `idea-*` and 14 `workflow-*` actions | regenerate the catalogue from the code before using it as a parity baseline; see [api-action-catalogue.md](api-action-catalogue.md) | 0 (this patch) |
| R-14 | The domain ownership matrix is stale about Ideas | Medium | the matrix says "Ideas: no canonical table verified"; `db/migrations/0034_ideas.sql`, `api/_lib/ideas.ts`, `/ideas` and `docs/domain/idea-aggregate.md` all exist | correct the matrix in a documentation PR; do not re-plan a domain that is already built | 0–1 |
| R-15 | Phase 0 documents disagree because they were written at different refs | Medium | the journey baseline cites `5706f50`, the navigation doc cites `8e9d04d`, the dependency map cites `0a119a5`, this inventory cites `2c77acb` | always state the ref; treat the newest ref plus the code as authoritative; reconcile rather than overwrite | all |
| R-16 | Agents follow Bun/Vite rules because `AGENTS.md` and the skills still describe them | Medium | `AGENTS.md` and 24 skills predate the mission | #204 updates them; until then, every PR body states which rules it applied | 9 (#204) |
| R-17 | Unused dependency and unused component survive into the new tree | Low | `@google/genai` declared with no import; `src/components/ui/WebsiteLink.tsx` unreachable in the static import graph; `scripts/a11y/_explore.mjs` and `_ovf3.mjs` are scratch files | decide each explicitly; "unused" is not proven, so no deletion without a caller search | 1–2 |

## Integration and deployment risks

| ID | Risk | Severity | Evidence | Mitigation | Phase |
|---|---|---|---|---|---|
| R-18 | A provider path changes and the integration silently stops | High | Meta, Telegram, Resend and Vercel cron all call fixed paths (`/api/webhooks/*`, `/api/social/oauth`, `/api/social/data-deletion`, `/api/cron/social`, `/api/channels/feed`) | paths are external contracts: keep them byte-identical; add a smoke test per path | 2–8 |
| R-19 | Legal and data-deletion URLs break | **STOP** | Meta review depends on `/privacy-policy`, `/terms`, `/data-deletion`, `/data-deletion/confirmed` at the registered domain | settle decision D-6 before any app stops serving them | 2 |
| R-20 | Credentials are unavailable in the new deployment | **STOP** | `META_*`, `RESEND_*`, `S3_*`, `CRON_SECRET`, `ASSISTANT_ENCRYPTION_KEY`, `PRICING_ADMIN_UIDS`, `DATABASE_URL` are all required for full behaviour; none is verifiable from the repository | list every variable per app in the phase 8 environment matrix and confirm provisioning with the owner before cutover | 8 |
| R-23 | The accessibility audit cannot be re-measured against a frozen commit | Medium | `.github/workflows/a11y-browser.yml` has no `workflow_dispatch` and fires only on `pull_request` with a path filter on `src/**`, `api/**`, `scripts/a11y/**` and `tests/a11y-static.test.ts` | Any later "accessibility preserved" claim either comes from a pull-request run or has no evidence at all; adding a manual trigger is a workflow change and needs its own review | 2 |
| R-21 | Per-app deployments change rate limiting and CORS/cookie behaviour | Medium | limits live in both the Vercel adapter and Express; auth cookies and redirects are same-origin today | design the auth callback and cookie scope per app before the first split deployment; test cross-app navigation return URLs | 8 |
| R-22 | SEO regressions on public pages | Medium | `scripts/generate-public-seo.mjs` and `verify-build-assets.mjs` run inside `npm run build` | port both to the app build, keep the sitemap/robots output identical, verify with the SEO test | 2 |

## Open unknowns (recorded, not guessed)

| ID | Unknown | Why it matters |
|---|---|---|
| U-1 | Whether the deployed environment has every credential in R-20 | behaviour differs from the repository without them |
| U-2 | Meta app type, review status and which pages/accounts belong to the workspace | publishing and webhooks cannot be validated without it |
| U-3 | Actual row counts and production data shape | a migration that assumes shape can destroy data |
| U-4 | Whether `npm run contract:verify` passes at this ref given R-13 | the parity baseline depends on it |
| U-5 | Whether the 127 test files pass at this ref | answered by the baseline run recorded below; this document still did not execute them |
| U-6 | Which of the eight decisions D-1…D-8 the owner has already made outside the repository | every extraction depends on them |

## Stop conditions (mission section 16, made concrete here)

Stop the affected path and report if: existing behaviour cannot be established (R-15, U-5); a change would rewrite production data (R-09); domain ownership is ambiguous (D-1…D-8); authorization is insufficient for a new sharing model (R-10); a provider integration cannot be preserved (R-18); a required secret is unavailable (R-20); baseline tests cannot be established (U-5); external URLs would break (R-02, R-19); a schema decision is unapproved (R-09).

## Baseline at the inspected ref

Recorded from the CI run on `2c77acb` (workflow runs `50691036047` and `50691043183`), reported to this task by the orchestrating agent. This document does not re-run them and does not claim to have observed them.

| Area | Result |
|---|---|
| CI | 21/21, including the migration dry-run, applying the chain to a disposable database, the read-only tenant integrity audit, the tenant-boundary PostgreSQL regressions, unit + contract + integration suites, the anti-skip gate, the style layer and the production build |
| End-to-end journey | passed with PostgreSQL, the Auth emulator and Chrome |
| CodeQL | passed |
| Skills index | current |
| Browser accessibility audit | **not measured** — see R-23. This is a gap in the baseline, not a pass |

The baseline is green for every behavioural gate that can run on a frozen commit, and the one gate that cannot is named above rather than assumed.
