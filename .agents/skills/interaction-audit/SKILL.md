---
name: interaction-audit
description: Trace every button, form and link of a screen through the state it changes and the answer it waits for, to find the ones that do nothing, undo themselves, or say they worked when they did not.
---
# Interaction Audit

## Purpose and scope

Owns the question "does each control do what its label promises, to the end?". It reads a screen control by control: the handler, the calls it makes in order, the state each call writes, and what the person sees when a call is slow or fails. It does not own the journey between screens (`frontend-product-flow-architect`), the look of a control (`web-design-guidelines`), or how a component should be written (`react-best-practices`).

## When to activate

- A person says a button does nothing, a dialog closes without saving, or a screen shows old data.
- A screen was moved, split or rewritten, and its controls were kept.
- Shared state changed: a provider, a hook used by several screens, or the market and place in the URL.
- Before a release, on the few journeys that carry the work: record a competitor, log a contact, issue a proposal.

Not for a wrong API answer (`backend-api`) or a slow page (`performance-and-seo`).

## Required investigation

1. List every control of the screen: buttons, form submits, selects, links, row actions, keyboard shortcuts. A control left off the list is not audited.
2. Read what the screen shares with others before reading any handler: its contexts, its hooks, and the query string. Write what each setter changes besides its own value.
3. Read the test of the screen, so a finding names the case the test missed.

## Engineering principles

- **The label is the contract.** Judge the final state against the words on the control, not against what the handler was meant to do.
- **Order matters more than presence.** Each call can be right alone and wrong after another. Follow them in the order they run, across `await`.
- **An answer that was never checked is a claim.** "Saved" may appear only after the write answered. An empty list may appear only after a successful read.
- **A finding is a trace.** It names the control, the calls in order, the state after each, and the first step where the result leaves the promise.

## Implementation guidelines

### Trace one control

| Step | Question |
| --- | --- |
| Handler | Which function runs, and is it reached with the state the screen is really in? |
| Calls | What does each call read, write and reset, in order? |
| Wait | What does the person see while it waits, and what does a second press do? |
| Failure | Where does a refusal go, and is the typed text still there? |
| End | Does the screen show the new truth without a reload? Is focus somewhere sensible? |

### The patterns to look for

- **Undo.** A later call resets what an earlier one set, often through a shared setter.
- **Race.** Two reads answer out of order and the older one wins. The repository's guard is `createRequestSequenceGuard` in `@aqar/shared-utils`.
- **Effect against handler.** An effect watches the value the handler set and puts it back, or runs again on every render because an object in its dependencies is new each time.
- **Dead path.** The condition around the real work is never true in this state.
- **Missing step.** The control validates, or sets a flag, and never calls the API.
- **Leftover.** An error is shown over the rows of the previous filter, or a dialog opens with the last record's text.
- **Silent failure.** A `catch` that returns an empty list or does nothing, so a failed read looks like "you have none". The rule is in `code-review`.
- **Lost choice.** A link drops `market` and `place` from the URL, so the next screen answers another question (D-024).

### After a finding

Write the failing test first, at the level where the person meets the bug: render the screen, press the control, and assert what is shown. Then fix the smallest place that owns the state.

## Anti-patterns

- Reporting that a handler exists as proof that a control works.
- Auditing the screen from its code only, when it can be opened.
- One list of twenty suspicions with no trace.
- Fixing a race with a delay.
- Testing that a setter was called instead of what the person sees.

## Security considerations

- Press destructive controls on the local rig with synthetic data only. Never audit by pressing buttons in production.
- A control that is hidden is not a control that is refused. If hiding it is the only protection, that is a `security-review` finding.

## Testing and validation

- Open the screen in Arabic and English, press each control with a pointer and from the keyboard, then again with the API refusing.
- Each fixed finding has a test that fails on the old code.
- Say which controls were traced, which were only read, and which were left out.

## Definition of done

- Every control on the list has a verdict: works, broken with its trace, or not checked with the reason.
- Each broken one has a test and a fix, or an issue with the trace in it.
- No claim that a screen works rests on reading alone.

## Related skills

`react-best-practices` for the fix, `testing-quality` for the test, `frontend-product-flow-architect` for the journey, `web-design-guidelines` for keyboard and focus, `code-review` for silent failures.
