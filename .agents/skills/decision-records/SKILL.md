---
name: decision-records
description: Record a program-shaping decision in this repository's decision log - the one authoritative location, its format, its statuses, and how an entry is superseded.
---
# Decision Records

## Purpose and scope

Owns where a decision is recorded and in what shape. The repository has one decision log, `docs/decisions/decision-log.md`, and this skill keeps it the single source: one row per decision, a stable ID, a status that says who decided, and a link to the document that owns the detail. It does not own the specification a decision points at, and it does not own the glossary.

## When to activate

- A decision shapes the program and future work depends on it: domain ownership, schema direction, authorization model, deployment topology, versioning policy, a rule other agents must follow.
- A task forces a choice between two defensible options and the choice will outlive the task.
- A previously recorded decision is being replaced, narrowed or withdrawn.
- An audit or review concludes something the next agent must not re-litigate.

Not for: a technical choice inside existing constraints (that belongs in the PR body), a bug fix, a style preference, or an open question with no recommendation yet.

## Current state

Read the log before adding to it; do not trust this paragraph over the file.

- **The one location is `docs/decisions/decision-log.md`.** It is a single Markdown table: `| ID | Date | Decision | Status | Evidence / consequence |`.
- Statuses are `Approved (owner)`, `Proposed`, and `Superseded`. An entry marked `Approved (owner)` is a claim that the owner decided, not that the agent recommended it.
- IDs run `D-001` upward and the rows are **not** in ID order in the table (`D-006` sits above `D-008`, and `D-005` last). Do not renumber to tidy it; the ID is the stable reference.
- The log's own rules, which this skill enforces: search before proposing, record only resolved or explicitly proposed decisions, and link the document that owns the detail instead of copying it.
- **There is no `docs/adr/` directory and none is to be created.** `docs/agents/domain.md` used to tell agents to create `docs/adr/NNNN-<decision>.md`; that instruction is removed, because it contradicted a log that already exists and already carries owner approvals with evidence links.

## Required investigation

1. Search `docs/decisions/decision-log.md` for the subject before writing: the decision may already exist, or may have been superseded.
2. Find the document that owns the detail (`docs/architecture/**`, `docs/database/**`, `docs/security/**`, a skill). If none exists, the decision is not ready to record; write the owning document first.
3. Check the issue, the PR and the skill that touches the subject for an earlier statement of the same rule, so the log links rather than duplicates.
4. Establish who decided. The owner's words in a conversation, an issue comment or a review are the evidence; an agent's own recommendation is not.
5. Read the highest existing ID, not the row count, to pick the next one.

## Engineering principles

- **A decision, not a specification.** One row states what was decided and links to the detail. A row that explains an implementation will drift from it.
- **The status is the evidence.** `Approved (owner)` requires the owner's decision; `Proposed` is the honest status for a recommendation still waiting.
- **The log is append-only in spirit.** An approved row is never edited to say something else; it is superseded by a new row.
- **The ID is a reference other documents use.** Renumbering breaks every citation.

## Implementation guidelines

**Adding an entry.** Append a row:

```
| D-0NN | YYYY-MM-DD | <the decision, one sentence, present tense> | Approved (owner) / Proposed | [<Owning document>](<relative link>) plus what changed and what remains open |
```

`D-0NN` is the highest existing ID plus one. The date is the date the decision was taken, not the date the row was typed. The evidence cell links the owning document with a relative path so `pnpm check:docs` can hold it, and names any residual risk or unverified part.

**Superseding.** Add a new row with a new ID that states the replacement, and change the old row's status to `Superseded` with a pointer to the new ID. Do not delete the old row and do not rewrite its decision text.

**A decision made mid-task.** Three cases, and only two of them are log entries:
- The owner decided something in the task conversation: record it as `Approved (owner)` with the conversation as the evidence.
- You are recommending something the owner has not decided: record it as `Proposed`, and say in your report that it is a proposal.
- You chose between defensible options inside existing constraints: that is not a log entry. Put it in the PR body and, if it becomes a standing rule, in the skill that governs the work.

**Glossary.** Terms stay in `docs/agents/domain.md`, which creates `GLOSSARY.md` lazily. Do not move vocabulary into the decision log.

### The row to copy

Append one row to the table in `docs/decisions/decision-log.md`. Do not create a section, a file or a directory.

```md
| D-0NN | YYYY-MM-DD | <what was decided, one sentence, present tense> | Approved (owner) / Proposed | [<Owning document>](<relative link>) plus what changed and what remains open |
```

Filled in, as an illustration rather than a row in the log:

```md
| D-0NN | 2026-12-22 | The public pricing page reads only the `website-pricing-public` action and never the authenticated surface. | Approved (owner) | [Action-level authorization matrix](../security/action-level-authorization-matrix.md). The public action's rate limit stays as it is; the read shape is open. |
```

- `D-0NN` is the highest existing ID plus one, read from the file, not from the row count.
- The date is the day the decision was taken, not the day the row was typed.
- The evidence cell links the owning document by relative path, so `pnpm run check:docs` holds it.
- `Approved (owner)` is a claim about the owner's words. If the words are yours, the status is `Proposed`.

### The commands

```bash
rg -n "D-0" docs/decisions/decision-log.md | tail -3      # the IDs, and where they sit in the table
grep -c '^| D-' docs/decisions/decision-log.md            # 8 rows at 64f5087; the count is not the next ID
gh pr list --state open --search "D-0" --limit 20         # an ID another open PR already claims
pnpm run check:docs                                       # every relative link resolves
```

An ID another open PR claims is taken: check before writing, because two rows with one ID is the defect the log cannot absorb.

### Pass or fail

Pass when exactly one row was added; its ID is unique and is the highest plus one; its status matches the evidence and the evidence is named; the owning document exists and says the same thing; `pnpm run check:docs` exits 0; and any superseded row is marked `Superseded` with a pointer and its text unchanged.

Fail when two rows carry one decision, an agent's recommendation is marked `Approved (owner)`, an approved row was edited, the table was renumbered, a row's link does not resolve, or a row has no owning document.

## Anti-patterns

- Creating `docs/adr/` or a second decision file because the format felt wrong. The log exists; extend it.
- Marking an agent's own recommendation `Approved (owner)`.
- Editing an approved row in place to reflect a later decision.
- Renumbering to close the gaps in the table.
- Copying a specification, a schema or a skill's rules into the evidence cell.
- Recording an open question as a decision so the row count looks complete.
- Recording a decision with no owning document, so the row is the only place the detail exists.

## Security considerations

- A decision that changes authentication, authorization, tenant isolation, data sharing, retention or deployment is the owner's to make. Never record it as approved on the owner's behalf, and never let the row become the justification for a change the owner did not see.
- The log is a public document on a public repository. No secrets, credentials, customer data, internal hostnames or unpatched-vulnerability detail in a row or in the document it links.
- A security decision states its residual risk explicitly, as `D-005` does, rather than implying the risk is gone.

## Testing and validation

- `pnpm check:docs` passes: every relative link in the new row resolves.
- The ID is unique and is the previous highest plus one.
- The status matches the evidence: if the evidence is an owner's message, `Approved (owner)`; if it is a recommendation, `Proposed`.
- The owning document says the same thing as the row; if it does not, one of them is wrong and the row is not finished.

## Definition of done

- One row added to `docs/decisions/decision-log.md` with a unique ID, the decision date, an honest status and a resolving link.
- The owning document exists and carries the detail the row links to.
- Any superseded row is marked and points at the new ID, with no text rewritten.
- No new directory, no second log, and no restatement of a specification.
- If the decision was the owner's, the report names the evidence it came from.

## Related skills

`domain-modeling` for what a decision is about, `security-review` for the security decisions that need one, `issue-delivery` for where a decision is recorded in a PR, `skill-maintenance` when a decision changes a standing rule.
