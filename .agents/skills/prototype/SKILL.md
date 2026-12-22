---
name: prototype
description: Build an isolated throwaway experiment to answer a specific UI or state question before production implementation.
---
# Prototype

## Purpose and scope

Owns the throwaway experiment: answering one question about a screen, a state or a behaviour before anyone commits to building it. A prototype is evidence, not code to keep. It does not own the design decision that follows (`frontend-design`), the journey it belongs to (`frontend-product-flow-architect`), or the implementation that replaces it.

## When to activate

- A screen's layout, density or interaction is genuinely undecided and opinions are cheap.
- A state question cannot be settled by reading code: what an empty pipeline looks like, how a long Arabic label wraps, whether a drawer or a page fits.
- A behaviour is uncertain: how a filter behaves with two thousand rows, whether a streamed panel helps.
- Someone proposes building a feature whose shape nobody has seen.

Not for: a bug you already understand, a decision the repository can answer, or work you intend to keep.

## Required investigation

1. Read the nearby conventions first: `src/styles/tokens.css` and `src/styles/primitives.css` for values and layout, `src/components/ui` for the components a screen composes, and the feature folder that owns the closest screen. A prototype that ignores the design system answers a question the product cannot use.
2. Read the guard you are about to bypass: `scripts/check-style-layer.mjs` enforces that screens write no styling of their own, so a prototype that adds CSS to a screen is testing something the product forbids.
3. Decide the question in one sentence, and whether the experiment is visual or behavioural. If it needs two sentences, it is two experiments.
4. Identify the data shape you need, and take it as synthetic fixtures rather than a live query.

## Engineering principles

- **One question per experiment.** A prototype that tests three things tells you nothing about which one failed.
- **Throwaway is a design constraint.** No shared component, no production route, no migration, no change to `src/services`. If it must touch production code to run, the question is not a prototype question.
- **Isolation is environmental, not a promise.** `scripts/rig-up.sh` brings up a local PostgreSQL, the schema, the Firebase auth emulator, one verified user, a seeded throwaway workspace and the app on port 3000, and refuses a hosted connection. Use it instead of pointing anything at a real database.
- **Synthetic data only.** No customer records, no exports, no production ids, no real emails.
- **A prototype that cannot be deleted cheaply was not a prototype.**

## Implementation guidelines

**Where it lives.** A clearly named scratch location outside the tracked tree, or a disposable branch whose name says so (`prototype/<question>`). Never the repository root: `testing-quality` requires scratch and one-off captures to stay out of it.

**How it runs.** One existing command - `pnpm dev` with the rig already up - not a new script, a new dependency or a new config file. A prototype that needs its own toolchain is a project.

**How it is labelled.** The first line of the file, the branch name, or both: experimental, not for merge. Anyone who opens it must know within a second.

**What it renders.** Real tokens and real primitives where the question is about layout; obviously fake data where the question is about density. Both directions: Arabic RTL first, then English LTR, because a layout that only works in one is not a layout.

**How it ends.** Write down what it validated, what it did not, and what it would take to build for real. Then delete it, or promote the validated decision into a normal change with its own tests. Do not leave it behind for someone to discover and adopt.

## Anti-patterns

- A prototype promoted to production by renaming the folder.
- A scratch file in the repository root, or a screenshot committed beside it.
- A prototype wired to the real API "just to see real data".
- New dependencies, a new build step or a new config file for an experiment.
- Keeping experimental code in a production route, a migration, or a shared component.
- A summary that says "it works" without saying which question it answered.
- Reusing a prototype as the implementation because it was already there.

## Security considerations

- Never point a prototype at a hosted database, a production Firebase project, or a live provider key. `rig-up.sh` exists so this is the easy path.
- Synthetic data must be obviously synthetic: no copied names, emails or company records, even "just for realism".
- A prototype that calls a provider costs money and can publish; use a stub.
- Do not paste real customer content into a scratch file, a screenshot or a commit message.

## Testing and validation

- The validation is the summary, not a test suite: which question, which observation, what changed your mind.
- If the experiment claims a behaviour (a filter returns the right rows, a state renders), keep the check that proves it and carry it into the real implementation's test rather than the prototype's.
- Delete the prototype and confirm the tree is clean: `git status` shows nothing added, and no branch is left dangling.
- Report what you observed in both directions and on a narrow screen, or say that you did not.

## Definition of done

- The question is answered in writing, with what was observed rather than what was hoped.
- The experiment is deleted, or its validated decision is carried into a normal change.
- Nothing experimental reached a production route, a migration, a shared component or the default branch.
- No production service, credential or customer record was involved, and the local rig is where the evidence came from.
- What the experiment did not settle is stated.

## Related skills

`frontend-design` for the direction the answer feeds, `frontend-product-flow-architect` for whether the screen should exist, `testing-quality` for where tests and scratch files belong, `security-review` if the experiment touches an entry point.
