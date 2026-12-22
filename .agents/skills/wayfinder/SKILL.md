---
name: wayfinder
description: Plan a large initiative with an unclear destination or decision path before implementation, using the evidence and tracker conventions this repository already has.
---
# Wayfinder

## Purpose and scope

Owns the plan for multi-session work with unresolved scope: naming the destination, separating what is known from what is decided, sequencing the work, and naming the next decision. It does not own the implementation (`issue-delivery`), the research that fills a gap (`research`), or the decision record once something is settled (`decision-records`).

## When to activate

- Multi-session work with unresolved scope: a migration, an extraction, a programme with phases.
- A request that names an outcome but not a path.
- Work that spans several issues, lanes or agents.
- A plan exists but nobody can say what "done" means for the current phase.

Not for: a single ticket with clear acceptance criteria, or a task where the destination is obvious and only the work remains.

## Required investigation

The repository already holds the evidence a plan needs. Read it before writing one.

- `docs/README.md` is the map of the documentation; start there rather than searching blind.
- `docs/architecture/current-state-assessment.md` for what is true now, `architecture-gap-analysis.md` for what is missing, and `conflict-duplication-register.md` for where two documents disagree.
- `docs/roadmap/universal-platform-evolution-plan.md` and `implementation-backlog.md` for what is already proposed, so a new plan does not become a third backlog.
- `docs/decisions/decision-log.md` for what has already been decided, and `decision-records` for how to add to it.
- `docs/agents/issue-tracker.md` for the tracker conventions, and the open issues and PRs for what is already in flight.
- The actual code for the area, because a plan built from documents alone plans for a system that may not exist.

## Engineering principles

- **Inspect before planning.** Code, architecture, issues and roadmap first; a plan written from the request alone is a wish with headings.
- **Name the destination in one sentence.** If it takes two, there are two initiatives.
- **Separate facts, decisions and tasks.** A fact is observed, a decision is taken by someone who can take it, a task is work. Mixing them is how a plan turns an assumption into a commitment.
- **Show dependencies and the next decision.** The plan's job is to make the next step obvious to someone who was not in the conversation.
- **Use the tracker's conventions only when asked to create tracker artifacts.** Do not duplicate backlogs, and do not create issues, labels, branches or boards without authorization.
- **Keep proposed platform workflows distinct from verified current behavior.** This repository has been bitten by a roadmap read as a description of what exists.

## Implementation guidelines

**The shape of a plan.** A destination; the current state with evidence paths; the phases with an exit criterion each; the decisions still open with who owns them; the risks with a trigger; and the next action. Anything longer belongs in the documents it links.

**Phases and gates.** Each phase states what must be true before the next one starts, in evidence rather than intent. A phase that ends with "mostly done" has not ended. `application-architecture` supplies the criteria for deciding whether a piece earns its own app; `workspace-architecture` supplies the phase gate for the stack.

**Sequencing.** Put the piece that unblocks others first, and the piece that is reversible before the piece that is not. If two phases can run in parallel, say which files each touches so the lanes do not collide (`agent-coordination`).

**Unknowns.** List them explicitly with the cheapest way to resolve each. An unknown that is not written down becomes an assumption that is not examined.

**Reporting.** After a phase, report what was inspected, what was implemented, what was preserved, what was tested and what is blocked. A percentage comes from the acceptance criteria actually met.

### The phase-gate table

A plan is checkable when every phase has one row. Copy this table into the plan; a phase without a row is a heading, not a phase.

| Phase | Owner | Exit condition (one sentence a check can settle) | Check command | Evidence recorded | Closed on |
|---|---|---|---|---|---|
| 1. <name> | <issue #> | <e.g. "every legacy route has a parity record"> | `pnpm run test:e2e` | `docs/architecture/frontend-screen-consolidation-register.md` | - |

- **Owner** is one issue number. Two owners is two phases.
- **Exit condition** is evidence, not intent: "the suite passes on this phase's head", not "the suite is green".
- **Check command** is a real script: `pnpm run <script>` from `package.json`, or a documented `node scripts/<file>.mjs`. A phase whose exit condition has no command is a phase nobody can close.
- **Evidence recorded** is the path the result is written to, so the next reader does not rerun it.
- **Closed on** is the date the gate was checked, with the commit it was checked on.

### The tracker commands

The map and its tickets are GitHub Issues (`docs/agents/issue-tracker.md`). The commands, in the order a plan uses them:

```bash
gh repo view --json nameWithOwner                        # confirm the repository before any write
gh issue list --state open --label wayfinder:map --limit 20
gh issue list --state open --label "wayfinder:task" --limit 50
gh issue view <n> --json number,title,body,labels,state,assignees
gh label list --limit 100                                # inspect the taxonomy before creating a label
gh issue create --title "<destination>" --label wayfinder:map --body-file <path>
```

- One `wayfinder:map` issue holds Destination, Notes, Decisions so far, Not yet specified and Out of scope.
- Each child ticket carries one `wayfinder:<type>` label - `research`, `prototype`, `grilling` or `task` - and is a native sub-issue of the map where the tracker supports it.
- A ticket is startable only when it has no open blocker. Blocking is a native dependency; where that is unavailable the child's body carries `Blocked by: #<n>`, which is what `gh issue view <n> --json body` is read for.
- Claim a ticket by assigning it before research or implementation, and resolve it by commenting the decision or evidence and closing it.
- Inspect the existing labels first: a near-duplicate `wayfinder:*` label splits the map into two lists nobody reconciles.

### Stop conditions with a number

The qualitative stops above are the ones this repository recognises. Three numeric ones make them checkable:

- **Two failed gate checks on the same criterion stop the phase.** Rerun after a change; if the same check fails twice for different reasons, the exit condition is wrong, so re-scope the phase instead of attempting a third fix. Two is a starting value set on 2026-12-22.
- **A phase whose diff exceeds `size:L` splits.** `docs/agents/pr-labels.md` puts `size:L` at 100-499 changed lines and `code-review` asks for under 400 where possible; a phase over that is two phases.
- **A phase with no command in its Check column is not a phase.** It is a task list, and it gets no row until the command exists.

### Pass or fail, per gate

A gate passes when, on the phase's head commit: the Check column's command exits 0 and its output is recorded at the Evidence path; every stop condition named for the phase was evaluated and none was hit; the next phase's row exists with an owner, or the plan says the next phase is unspecified; and `pnpm run check:docs` exits 0 for the plan document.

It fails when the evidence path does not exist, when the command was not run on that head, or when "mostly done" is the exit condition.

## Multi-phase missions

A mission that replaces a live system over several phases needs a plan you can stop at, not a plan that assumes the end.

- **Name the phases and each gate.** What must be true before the next phase may start, in evidence rather than intent. A phase that ends with "mostly done" has not ended.
- **State the stop conditions up front.** The ones this repository already recognises: existing behaviour cannot be established, a step would rewrite production data, domain ownership is ambiguous, authorization is insufficient for a new data-sharing model, a provider integration cannot be preserved, a required secret is missing, the tests cannot establish a baseline, a change would silently break an external URL, or a schema needs a decision nobody made. Hitting one stops that path and is reported, not worked around.
- **Keep the current and target states separate in every artifact.** A phase plan that describes the target as the current state is how a migration ships a lie into its own documentation.
- **One phase, one issue, one PR.** The plan says which issue owns each phase and what its exit report contains.
- **Plan the next gate, not all seven.** Later phases depend on facts the earlier ones produce; write them at the resolution the evidence supports today and say which parts are provisional.

## Anti-patterns

- A plan with no destination, only a list of tasks.
- A second backlog beside the roadmap and the issue tracker.
- Phases with no exit criterion, so nothing is ever finished.
- A plan that describes the target as the current state.
- Creating issues, labels, branches or a board because a plan implies them.
- Planning a schema or an authorization model that nobody approved.
- A percentage that came from a feeling rather than the acceptance criteria.
- Writing the plan for seven phases when only the first can be evidenced.

## Security considerations

- A plan is a public artifact on a public repository: no secrets, credentials, hostnames, customer data, or unpatched vulnerability detail.
- Planning a change to authentication, authorization, data sharing or retention is a decision for the owner; the plan says it is open rather than assuming the answer (`decision-records`).
- A plan that proposes production data movement, a destructive migration or a live security test states the approval it needs and does not proceed on the plan's own authority.

## Testing and validation

- The plan's own test is checkability: for each phase, could a different agent read the exit criterion and decide whether it is met? If not, the criterion is an intention.
- Every evidence path in the plan resolves: read the file, do not cite a title.
- The stop conditions are stated and each has an owner to report to.
- Before the first phase starts, re-read the open issues and PRs: the work may already be in flight.

## Definition of done

- The destination is one sentence, and the current state cites paths that exist.
- Each phase has an exit criterion someone else could check, and the next decision is named.
- The open decisions are listed with an owner, and none is silently assumed.
- No duplicate backlog, issue, label, branch or board was created.
- What remains unknown, and the cheapest way to settle it, is written down.

## Related skills

`research` for filling a gap with evidence, `issue-delivery` for executing a phase, `decision-records` for what gets settled, `application-architecture` and `workspace-architecture` for the phase criteria, `agent-coordination` for lanes working in parallel.
