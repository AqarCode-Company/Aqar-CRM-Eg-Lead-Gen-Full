---
name: code-review
description: Review a focused diff for correctness, regressions, security, accessibility, data integrity, and verification gaps, using this repository's labels, PR template and its own record of what reviews have caught.
---
# Code Review

## Purpose and scope

Owns the review of a diff: what to check, how to report a finding, and what a reviewer owes the author. It does not own merging (`issue-delivery`), the checks themselves (`testing-quality`), or the database review detail the sections below route to.

## When to activate

- Reviewing a pull request or a patch before it lands.
- Reviewing your own diff before handing it over.
- Responding to a review comment, on either side of it.
- A change claims a check passed, or claims a behaviour the tree does not show.

## Required investigation

1. Read the PR body against the PR template: summary, scope and risk, project impact, data and rollback, verification, evidence. A body that does not say what was tested cannot be reviewed for correctness.
2. Read the linked issue and the declared file list, then `git diff --name-only` and compare. A file outside the declared list is a finding.
3. Read the full diff, not the summary of it, and then the callers of what changed.
4. Read the tests that cover the change, and check whether they would fail if the change were wrong.
5. Check the labels: `docs/agents/pr-labels.md` defines three axes - `type:` (4), `area:` (7) and `size:` (6), seventeen in total, defined in `.github/labels.json`. A `type:` that does not match the diff's nature, or an `area:` that misses the area touched, misroutes the review.

## Engineering principles

- **Understand expected behavior first.** A diff reviewed without a model of what it should do is proofread, not reviewed.
- **Report actionable bugs ordered by severity**, with location, impact, evidence and fix.
- **Do not report style preferences**, and do not infer a vulnerability without tracing input and protections.
- **Check authz, error paths, concurrency, retries, migrations, accessibility and compatibility when relevant.**
- **A wrong claim is a finding.** This repository's reviews have caught a check described as a CI gate that no workflow ran, a rule sentence that contradicted the code path beneath it, and a count that had drifted from the tree. Those were the most valuable findings of the night, and none was a syntax error.
- **Say what remains unverified.** Never claim checks ran without evidence.

## Implementation guidelines

**A finding.** State the location (path and line or function), the capability it gives an attacker or the behaviour it breaks, the impact, the evidence (the code path, the test, the command output), and the fix. One finding per comment, ordered by severity.

**A claim in the body.** If the PR says a check passed, look for the run or the output. If it says a route is covered, find the test. If it says a behaviour is unchanged, find the code that would change it.

**A docs or skills diff.** Review it as code: every stated command must exist in `package.json`, every cited path must resolve, every claim about the tree must match the tree, and a generated file must be regenerated rather than hand-edited. The index, the API contract and the SEO assets are generated; a hand edit to one is a finding.

**A migration or SQL diff.** Use the six checks below and route the detail rather than restating it.

**Responding to a review.** Re-read the current code before acting on every comment, human or bot. Fix valid findings minimally and add regression coverage where behaviour can regress. Explain an invalid finding with evidence, concisely. Resolve a thread only after the fix is present or the finding is shown not to apply.

## Database changes

For any diff that touches `db/migrations`, SQL in `api/_lib`, a constraint, an index, or a data-access path, add these six checks and route the detail rather than restating it:

- Schema from `db/migrations`, never from `db/schema.sql`; a new table has `workspace_id` and a documented owner (`database-schema-design`).
- Every new relationship is a composite workspace-qualified foreign key or an entry in `WRITE_RELATIONSHIPS` and `audit-tenant-integrity.mjs` (`tenant-boundaries`).
- The migration is additive or staged, has an accurate down file, and was replayed from empty (`database-migrations`).
- Values are bound, identifiers come from the allow-list, and the upsert cannot adopt a foreign row (`security-review`).
- Any new query has a named index or a plan, not a guess (`database-performance`).
- The database suites ran; a skipped suite is not a pass (`database-testing`).

## Anti-patterns

- Approving on a green check without reading the diff.
- A comment with no location, or a location with no fix.
- Reporting a style preference as a defect, or a hypothesis as a vulnerability.
- Reviewing the summary instead of the diff.
- Accepting "tested locally" as evidence.
- A docs review that skips the commands and paths, because "it is only markdown".
- Re-litigating a decision already recorded in the decision log.
- Resolving a thread whose fix has not landed.

## Security considerations

- Trace attacker-controlled input to the sensitive operation before reporting, and check the protection that exists rather than the one you would have written.
- The highest-value findings in this repository have been authorization gaps, a second decision point that agreed with the first, and a claim that made a guard look stronger than it is. Look for those before syntax.
- Never run a live system, a production credential or a real customer record to prove a finding; use the local rig or a test.
- A finding is not public disclosure: report it to the author and the issue, not to an external channel.

## Testing and validation

- The reviewer's own check is evidence, not authority: run the narrow command yourself when a claim decides the review.
- A skipped suite is not a pass; `node scripts/assert-db-suites.mjs <report>` exists so a green run with skipped database suites fails.
- If the PR claims a browser or E2E result, look for the run for that exact commit; a screenshot from an older head is not evidence.
- Report what you checked, on which commit, and what you could not check.

## Definition of done

- The diff was read in full, the callers inspected, and the tests read.
- Every finding has a location, an impact, evidence and a fix, ordered by severity.
- Every claim in the body was checked against the tree or the run, and the ones that were not are named.
- The declared file list matches the diff, and the labels match the change.
- The review says what remains unverified rather than implying it was covered.

## Related skills

`issue-delivery` for the merge gate and review workflow, `testing-quality` for what to run, `security-review` for the threat model behind a finding, `database-*` for the routed checks, `git-workflow` for what the branch should contain.
