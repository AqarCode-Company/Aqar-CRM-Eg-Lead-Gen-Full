# Worked Database Failures

- **Purpose:** each entry records a failure this repository actually had at the level of mechanism: the rule, the rows or statements that broke it, why the failure took down a whole unit, why the symptom appeared somewhere else, and the evidence that settled it. The skills carry the preventive rule; this file carries the case, so the next person recognises the shape instead of re-deriving it.
- **Rule for entries:** a case goes in only after the fix and its guard exist, and only with the commit, file or command that proves each claim. No customer data, no credentials, no reconstructed dialogue.
- **Status:** verified against `main` at `ec33b81`.

## 2026-12-20 — a region seed broke first sign-in, and the browser audit took the blame

**What the user saw.** A brand-new workspace could not get past sign-in: the app rendered its error screen instead of the CRM shell. The browser accessibility audit failed at the same place, timing out while waiting for `main#crm-main` inside `openRoute` (`scripts/a11y/audit.mjs`), which read as a selector or harness problem.

**The rule that arrived.** Commit `08d2dee` added a strict region chain in `api/_lib/db.ts`: a governorate has no parent, a city's parent is a governorate, an area's parent is a city, and the two rows must share a country. It is enforced in TypeScript, not by a `check` constraint, because a `check` cannot see another row ([PostgreSQL 16, constraints](https://www.postgresql.org/docs/16/ddl-constraints.html): a `check` may only reference the row being written; cross-row rules belong in `unique`, `exclude` or `foreign key`).

**The rows that broke it.** Three seeded areas pointed one level too high:

| Row | Parent it had | Parent the rule required |
| --- | --- | --- |
| `eg_city_el_gouna` (El Gouna) | `eg_gov_red_sea` | `eg_city_hurghada` |
| `eg_city_sahl_hasheesh` (Sahl Hasheesh) | `eg_gov_red_sea` | `eg_city_hurghada` |
| `eg_city_north_coast` (North Coast) | `eg_gov_matrouh` | `eg_city_alamein` |

A fourth defect rode along in the same list: the North Coast row was written **before** its parent, New Alamein, so even after re-parenting the batch would have failed on insert order.

**Why one bad row failed the whole bootstrap.** The seed is not a series of independent inserts. `ensureWorkspaceAndSeed` (`apps/growth-operations/features/crm/seedService.ts`) collects every missing reference row into one ordered list, writes it through `writeBatch` in chunks of 400, and the generic write path validates relationship targets within the batch before committing. A single row whose parent is the wrong level is rejected, and the rejection takes the whole chunk with it, so the valid rows in the same chunk never land either. `handleFirestoreError` then rethrows, `ensureWorkspaceAndSeed` throws, and the sign-in flow lands on the error screen.

It was also permanent. `seededVersion` only advances after `seedReferenceCollections` returns, so the next sign-in retried the same batch and failed the same way. Every new workspace, every time, with no way for the user to get past it.

**Why the symptom showed up somewhere else.** Puppeteer was waiting for a shell that could not render, and "the shell never appeared" is indistinguishable from a bad selector or a slow sign-in. The audit's stack trace pointed at authenticated navigation after the public-route pass and said nothing about the seed, so the timeout was read as a harness defect and the checkpoint recorded it that way. The audit workflow also watched only a short file list, so the commits after `292912bd` produced no audit run at all, which hid the change that caused it.

**Evidence that settled it.** The rejected batch returned `400 Parent region must be one level above and in the same country.` (`RELATIONSHIP_MISMATCH`, `api/_lib/db.ts`), `ensureWorkspaceAndSeed` threw on the same call, and a local rig reproduction (PostgreSQL, the Auth emulator, Chrome, the real login form) ended on the error screen before the fix and reached `main#crm-main` with every authenticated route rendering after it.

**Fix and guard.** `c972045` (`2f662b7` on `main`) re-parented the three areas under the city they sit in, ordered New Alamein before the North Coast, and moved the list into `apps/growth-operations/features/crm/seedRegions.ts` so the order could be stated in one place. `66ffe77` (`b22fbe0` on `main`) added `tests/seed-regions.test.ts`, which asserts unique ids, the three levels, each parent's level, the shared country and the insert order without touching a database. The two commits shipped to `main` on their own in PR #181 so main stopped breaking new workspaces without waiting for the accessibility branch.

**Rules it produced.** `database-schema-design` § *Seeds and reference data* (a seed is a write path: parent before children, hierarchy satisfied, its own guard test) and `database-testing` § *Guard tests that need no database*. The audit workflow now watches `apps/**` and `api/**`.

**What would have caught it earlier.** The guard test, run on the commit that added the rule rather than two commits later. The general shape: a constraint that lands on a table something already seeds is a change to that seed, and the seed's own test is the only check that runs before a user does.
