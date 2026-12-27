---
name: code-review
description: Review a diff or a pull request as a code reviewer - the purpose and principles of review, the six-axis checklist, the comment labels and examples, PR size and review timing, the stacked-PR and tenant-isolation practices, and the golden rules for the reviewer and the author - against this repository's labels, PR template and its own record of what reviews have caught.
---
# Code Review

## Purpose and scope

Owns the review of a diff: what to check, how to report a finding, and what a reviewer owes the author. It does not own merging (`issue-delivery`), the checks themselves (`testing-quality`), or the database review detail the sections below route to.

A good review is not only a bug hunt. It raises the quality of the code and its design, finds bugs and security, performance and maintainability problems early, moves knowledge between the people on the change, and holds the project's standards for style, architecture and security. It is not a chance to prove the reviewer is smarter than the author.

## When to activate

Activate whenever the task is to review: "work as a code reviewer", "review this PR", "code review", or any request to review a diff before it lands, including when the request tells another agent to do it.

- Reviewing a pull request or a patch before it lands.
- Reviewing your own diff before handing it over.
- Responding to a review comment, on either side of it.
- A change claims a check passed, or claims a behaviour the tree does not show.

## Required investigation

1. Read the PR body against the PR template: summary, scope and risk, project impact, data and rollback, verification, evidence. A body that does not say what was tested cannot be reviewed for correctness.
2. Read the linked issue and the declared file list, then `git diff --name-only` and compare. A file outside the declared list is a finding.
3. Read the design before the lines: what the change is for, where it puts the logic, and whether the approach fits this repository. A diff read line by line without a model of its design is proofreading, not review.
4. Read the full diff, not the summary of it, and then the callers of what changed.
5. Read the tests that cover the change, and check whether they would fail if the change were wrong.
6. Check the labels: `docs/agents/pr-labels.md` defines three axes - `type:` (4), `area:` (7) and `size:` (6), seventeen in total, defined in `.github/labels.json`. A `type:` that does not match the diff's nature, or an `area:` that misses the area touched, misroutes the review.

## Engineering principles

- **Understand expected behavior first.** A diff reviewed without a model of what it should do is proofread, not reviewed.
- **Report actionable bugs ordered by severity**, with location, impact, evidence and fix.
- **Do not report style preferences**, and do not infer a vulnerability without tracing input and protections.
- **Check authz, error paths, concurrency, retries, migrations, accessibility and compatibility when relevant.**
- **A wrong claim is a finding.** This repository's reviews have caught a check described as a CI gate that no workflow ran, a rule sentence that contradicted the code path beneath it, and a count that had drifted from the tree. Those were the most valuable findings of the night, and none was a syntax error.
- **Say what remains unverified.** Never claim checks ran without evidence.
- **Criticize the code, not the person.** Write "this code ..." rather than "you did ...". Assume the author thought the change through and did not set out to do something bad; a defensive author hides the problem you need to see.
- **Be specific.** Not "this code is bad" but "the race condition happens if two requests arrive at the same time". A comment nobody can act on is noise.
- **Suggest a way forward.** Do not stop at the criticism: propose an alternative, or ask "what do you think about doing it this way?".
- **Separate blocking from non-blocking.** Say which comments must be fixed before merge and which are improvements, so the author is not guessing what the review is holding.
- **Settle the design before the details.** Agree on the approach and the placement before arguing about lines: a correct line inside the wrong design is still a rewrite.

## Implementation guidelines

**A finding.** State the location (path and symbol or function), the capability it gives an attacker or the behaviour it breaks, the impact, the evidence (the code path, the test, the command output), and the fix. One finding per comment, ordered by severity.

**A comment.** The same finding at three levels, from what not to write to what to write:

- Bad: "this code is awful".
- Better: "this code can break if two requests arrive at the same time."
- Excellent: "with two concurrent requests on the same batch we can lose atomicity. Suggestion: use a transaction, or add a lock at the workspace level. See `executeWriteOps` in `api/_lib/db.ts`. Blocking if this is a critical path."

An excellent comment carries the location, the scenario, the consequence, a suggested fix, and whether it blocks. Name the file and the symbol, never a line number: a line number is true only until the next commit and sends the next reader to the wrong function (`skill-maintenance`).

Label every comment, so the author knows what each one asks of them:

- `nit:` a small improvement, not blocking.
- `suggestion:` an idea for a better approach.
- `question:` a request for clarification.
- `blocking:` must be fixed before merge.
- `praise:` something genuinely good in the change. Use it: it tells the author what to keep doing, and that is the knowledge transfer a review exists for.

**What to review.** Six axes, in this order, with the detail routed to the skill that owns it:

*Design and structure*
- Is the solution simple and clear? (KISS)
- Is there duplication that can be removed? (DRY, carefully; `application-architecture` owns where the shared piece belongs)
- Does it respect the project's architecture: tenant isolation, the shared packages, the app boundaries (`workspace-architecture`, `tenant-boundaries`)?
- Is the abstraction at the right level?

*Correctness*
- Edge cases.
- Error handling.
- Race conditions and concurrency.
- Null and undefined safety.

*Security*, the axis that matters most here
- Is identity (the Firebase token) the only source of truth (`security-review`)?
- Can the client force a `workspace_id`?
- Input validation and sanitization.
- Are there secrets or tokens in a URL or in the logs?
- Are the authorization checks at the API, not only in the UI?

*Performance*
- N+1 queries (`database-performance`).
- Unnecessary re-renders.
- Bundle size and lazy loading.
- Caching strategy.

*Maintainability*
- Clear names.
- Short functions that do one thing.
- Comments that explain why, not what.
- Enough tests, especially the negative tests for identity (`testing-quality`, `database-testing`).

*Project standards*
- Style and linting.
- Naming conventions.
- Package boundaries (`@aqar/*`).
- Arabic and English parity, in the skills and in the UI (`arabic-ux-content`).

**PR size and review timing.**

- Prefer a small, focused pull request: under 400 changed lines where possible, which is `size:L` at most in this repository's taxonomy (`docs/agents/pr-labels.md`).
- A `size:XL` or `size:XXL` diff, the size of #210, needs splitting or a staged review instead of one pass.
- Review within one working day where you can, so the change is not waiting on you.
- A draft pull request gets a review of direction and design, not of the fine detail, and the review says that is what it gave.

**Stacked and dependent pull requests.** Review in the order the stack lands: the foundation first, then the layers above it. Do not approve an upper layer before the layer under it is settled, because an approval on top of an unproven base approves a guess (`agent-coordination`).

**Security and tenant isolation as a standing checklist.** Keep a checklist specifically for identity and isolation rather than trusting a general read to catch it, and ask for explicit negative tests: the request that must fail, not only the one that must succeed.

**Documentation and skills.** When a behaviour changes or a skill is added, check the Arabic parity is there too, and that the index and the catalog were regenerated rather than hand-edited (`skill-maintenance`). Line numbers are forbidden as a permanent reference.

**CI as part of the review.** Do not approve a pull request whose CI is red. Ask for the exact-head CI after any large force-push, because a green run on a commit that no longer exists is not evidence (`devops-vercel` for what the workflows run, `issue-delivery` for the merge gate).

**A claim in the body.** If the PR says a check passed, look for the run or the output. If it says a route is covered, find the test. If it says a behaviour is unchanged, find the code that would change it.

**A docs or skills diff.** Review it as code: every stated command must exist in `package.json`, every cited path must resolve, every claim about the tree must match the tree, and a generated file must be regenerated rather than hand-edited. The index, the API contract and the SEO assets are generated; a hand edit to one is a finding.

**A silent failure.** Read every `catch`, every default and every early return in the diff, and ask what a person learns when it runs. These are findings:

- a `catch` that does nothing, or returns `null` or an empty list, so a failed read looks like "nothing is recorded";
- a log with no operation name, or one that prints the record instead of the error's code;
- a call to another service with no time limit, or a loop where one failing row stops the rest or hides which one failed;
- a job that answers 200 with nothing in its answer that says some of its work failed.

A failure that is ignored on purpose is fine when the line above it says why.

**A second reader.** `.claude/agents/` holds four read-only reviewers for Claude Code: `silent-failure-reviewer`, `test-gap-reviewer`, `database-reviewer` and `security-reviewer`. Start one only when the person or the task asks for a separate reviewer. Give it the changed files and the diff, and check each finding in the code before repeating it.

**A migration or SQL diff.** Use the six checks below and route the detail rather than restating it.

**Responding to a review.** Re-read the current code before acting on every comment, human or bot. Fix valid findings minimally and add regression coverage where behaviour can regress. Explain an invalid finding with evidence, concisely. Resolve a thread only after the fix is present or the finding is shown not to apply.

**The author's side.** The reviewer's checklist has a mirror for whoever opened the pull request:

- Write a clear description: why, what, and how to verify it.
- Keep the pull request small and focused.
- Answer every comment, even with "done" or "will do in a follow-up pull request".
- Do not take the criticism personally; it is aimed at the code.
- Use draft while the work is not ready for final review.

## Database changes

For any diff that touches `db/migrations`, SQL in `api/_lib`, a constraint, an index, or a data-access path, add these six checks and route the detail rather than restating it:

- Schema from `db/migrations`, never from `db/schema.sql`; a new table has `workspace_id` and a documented owner (`database-schema-design`).
- Every new relationship is a composite workspace-qualified foreign key or an entry in `WRITE_RELATIONSHIPS` and `audit-tenant-integrity.mjs` (`tenant-boundaries`).
- The migration is additive or staged, has an accurate down file, and was replayed from empty (`database-migrations`).
- Values are bound, identifiers come from the allow-list, and the upsert cannot adopt a foreign row (`security-review`).
- Any new query has a named index or a plan, not a guess (`database-performance`).
- The database suites ran; a skipped suite is not a pass (`database-testing`).

**The review's exit lines.** Six axes, six lines, written before the review is posted. A review that cannot fill one in has not covered that axis, and says so rather than leaving it out.

| Axis | Exit line |
|---|---|
| Design and structure | `Design: no finding` or the finding numbers that belong to it |
| Correctness | `Correctness: ...` |
| Security | `Security: ...` |
| Performance | `Performance: ...` |
| Maintainability | `Maintainability: ...` |
| Project standards | `Standards: ...` |

Then two closing lines that are not optional:

- `Ran: <command> on <sha> -> <result>`, once per check the reviewer actually executed, including the ones that passed.
- `Not run: <what>, because <why>`. A review records what it did not run, in the review itself. "Not verified" that stays in the reviewer's head is indistinguishable from "verified" to everyone else, and the next reader cannot tell which claims in the review are load-bearing. A suite that skipped belongs on this line, not in the passing column.

## Anti-patterns

- Approving on a green check without reading the diff.
- A comment with no location, or a location with no fix.
- Reporting a style preference as a defect, or a hypothesis as a vulnerability.
- Reviewing the summary instead of the diff.
- Accepting "tested locally" as evidence.
- A docs review that skips the commands and paths, because "it is only markdown".
- Re-litigating a decision already recorded in the decision log.
- Resolving a thread whose fix has not landed.
- Approving on a red CI, or on a run for a head that a force-push has replaced.
- Reviewing a huge diff line by line instead of asking for it to be split or staged.
- A comment that does not say whether it blocks.
- Not following up on whether the comments were resolved.
- Reviewing while angry or in a hurry.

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
- The review opened with what is good in the change where there was something good, and asked before assuming.
- Where the reviewer did not understand a choice, the question was asked: "can you explain why you chose this approach?".
- Every comment was followed up: the review says which ones were resolved and which are still open.

## Related skills

`issue-delivery` for the merge gate and review workflow, `testing-quality` for what to run, `security-review` for the threat model behind a finding, `database-*` for the routed checks, `git-workflow` for what the branch should contain, `agent-coordination` for stacked pull requests, `arabic-ux-content` for the parity check, and `skill-maintenance` for the no-line-numbers rule.
