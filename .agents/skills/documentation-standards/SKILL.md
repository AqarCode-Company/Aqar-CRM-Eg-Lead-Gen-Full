---
name: documentation-standards
description: Write, move or correct documentation in Aqar CRM - the index every document is listed in, which register says a document is canonical or historical, how a claim is dated, and the generated files nobody edits by hand.
---
# Documentation Standards

## Purpose and scope

Owns the documentation set as a system: where a document belongs, which document is canonical for a subject, how a claim about the tree is dated, how a superseded document is marked rather than deleted, and which files are generated. It does not own the decision log's format or statuses (`decision-records`), the skills and their maintenance (`skill-maintenance`), or the API contract's content (`backend-api`).

The division to keep: a **skill** states the rule an agent follows, a **document** holds the facts and the evidence behind it, and a **generated file** is the output of a script. A fact copied into all three is three places to drift.

## When to activate

- Adding, renaming, moving or deleting any Markdown file under `docs/` or in the repository root.
- A document states a number, a range, a phase, a route count or a version.
- A document contradicts the tree, or two documents disagree.
- Writing a phase report, an acceptance record, a research note or a register row.
- Touching a generated file: the API contract, the accessibility audit, the skills index, the contracts package.
- A change that makes an existing document false.

## Current state, dated

Re-read the tree; this is a snapshot at `main` `afb3e37` on 2026-12-24.

- **`docs/README.md` is the index.** Every Markdown file under `docs/` is listed there, grouped by subject rather than by folder, with the folder it lives in. It states its own rule: a new document gets a line in the list it belongs to, and a superseded document is marked as historical rather than deleted.
- **`pnpm run check:docs` resolves the links.** `scripts/check-docs.mjs` walks every `.md` file outside `node_modules`, `.git` and `dist`, fails on a relative link that does not resolve and on an empty file, and prints the count it checked: `docs: clean (213 markdown files checked)` at `afb3e37`. It checks links, not whether a sentence is true.
- **Counts that are scripted are not prose.** `pnpm run check:db-counts` compares the migration range and table counts that documents and skills state against `db/migrations`, and CI runs it before install. A number that a script checks is written the way the script expects; a number nobody checks carries its own date and its own command.
- **Registers exist, and one is authoritative per subject.** `docs/database/documentation-register.md` holds a status vocabulary and says which database document is canonical and which is historical; `docs/agents/skills-catalog.md` is the skills table; `docs/decisions/decision-log.md` is the only decision log, and `decision-records` owns its format.
- **Generated files, and the command that writes each:** `docs/architecture/api-contract.md` and `docs/architecture/api-contract.json` from `pnpm run contract:api`; `docs/a11y/a11y-audit.md` and `docs/a11y/a11y-audit.json` from `pnpm run audit:a11y`; `docs/agents/skills-index.md` and `docs/agents/skills-index.json` from `node scripts/generate-skills-index.mjs`; `packages/contracts/src/db-actions.ts` from `pnpm run contracts:generate`. `pnpm run check:skills-index` fails when the index is stale, and `tests/contracts.test.ts` fails on contract drift.
- **The root documents are part of the set:** `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, `ACCESSIBILITY.md`, `SECURITY.md`. `AGENTS.md` is the routing surface every agent reads first, and `CONTRIBUTING.md` carries setup, commands and the tenant invariants.
- **`docs/agents/` holds the tracker and glossary conventions**: `docs/agents/issue-tracker.md` for issues, labels and PR conventions, `docs/agents/domain.md` for the glossary and decision-record conventions.

## Required investigation

1. Does a document already own this subject? Search `docs/README.md` and the relevant register before writing a new file; a second document on the same subject is the defect this skill exists to prevent.
2. Is the document canonical, historical, or a report of what was true at a commit? Read the register row before editing a body that is deliberately preserved as evidence.
3. Is the file generated? If a script writes it, the change goes in the script or its input, never in the output.
4. Which claim in this document does the tree now contradict? Name the file or command that shows it before rewriting the sentence.
5. Does the document state a number? Find the script that checks it, or give the number a date and the command that printed it.
6. Will a link break? `pnpm run check:docs` answers that, and it must be run after a move or a rename.

## Engineering principles

- **One canonical document per subject.** Everything else links to it. A second document that restates the first is a future contradiction, not extra help.
- **Date every claim about the tree.** A statement about the stack, a count or a phase names the commit or the date it was checked. An undated present tense goes stale silently.
- **Preserve history, mark it.** A superseded body stays and gains a status line pointing at what replaced it, as `docs/database/documentation-register.md` does with its "Later corrections" section. Deleting a document deletes the evidence that a decision was made.
- **Facts in documents, rules in skills, output in generated files.** Do not restate a skill's rule in a document, and do not put a fact in a skill that a document already holds.
- **A generated file is never hand-edited.** If the output is wrong, the input or the generator is wrong.
- **A document that is not in the index does not exist.** The index line is part of the change, not a follow-up.
- **A claim nobody checks carries its provenance.** Command, commit, date, and the word "unverified" where it is unverified.

## Implementation guidelines

### Adding a document

1. Name the subject and find the register that owns it. If the subject already has a canonical document, edit that one.
2. Choose the folder by subject, not by convenience: `architecture/`, `database/`, `security/`, `deployment/`, `development/`, `engineering/`, `domain/`, `decisions/`, `reports/`, `agents/`, `migration/`, `a11y/`, `seo/`.
3. Write the body with its status line first: what it is, the commit or date it was verified against, and what it does not cover.
4. Add its line to `docs/README.md` in the table or list it belongs to, with the folder path.
5. Run `pnpm run check:docs`. A new document with a broken relative link fails the gate, and a relative link to a file you are about to create is not a plan, it is a red check.

### Correcting a false document

1. Find the evidence: the file, the script output or the commit that shows the tree disagrees.
2. If the body is a record of what was true at a commit, do not rewrite it. Add a dated correction section that names what is false now and where the current truth lives, which is the shape `docs/database/documentation-register.md` uses.
3. If the body is current instruction, correct it and date the correction.
4. If the false sentence also exists in a skill, correct the skill through `skill-maintenance` and say so in the task summary; a document corrected while its skill still lies is half a fix.

### Numbers, ranges and counts

- A count that a script checks is written where the script looks, and the script runs: `pnpm run check:db-counts` for the migration range and table counts, `pnpm run check:skills-index` for the skills index.
- A count nobody checks carries the command that printed it and the commit it was printed at, in the same paragraph. `docs/database/documentation-register.md` does this for the migration range it recorded at `f2ceb19`.
- A count that will change with every phase is written as a rule plus a date rather than a number, unless a reader needs the number to act.

### Reports and phase evidence

A report is a record of a moment, not a live document: it names its commit, its commands and their output, what passed, what did not, and what remains unverified. `docs/reports/phase-0-acceptance-report.md` and `docs/reports/open-defects.md` are the shape. A report is never edited to look better later; a later report supersedes it.

### Generated files

| File | Written by | Checked by |
|---|---|---|
| `docs/architecture/api-contract.md`, `docs/architecture/api-contract.json` | `pnpm run contract:api` | Read, not regenerated, to answer a question |
| `docs/a11y/a11y-audit.md`, `docs/a11y/a11y-audit.json` | `pnpm run audit:a11y` | The audit run itself |
| `docs/agents/skills-index.md`, `docs/agents/skills-index.json` | `node scripts/generate-skills-index.mjs` | `pnpm run check:skills-index` |
| `packages/contracts/src/db-actions.ts` | `pnpm run contracts:generate` | `tests/contracts.test.ts`, and the CI freshness step |

Editing one of these by hand produces a file that the next run overwrites and a diff that hides the real change.

## Anti-patterns

- A new document on a subject that already has a canonical one.
- A document that restates a skill's rules instead of linking to it.
- A stack or count claim with no commit and no date.
- Deleting a superseded document, or rewriting a historical body so it reads as if it were always true.
- Hand-editing a generated file, or committing a generated file the generator would not produce.
- A document with no line in `docs/README.md`.
- A relative link to a file that does not exist yet, left for a later commit.
- A "current state" section that has not been re-read against the tree since it was written.
- A report edited after the fact to remove a failure.

## Security considerations

- A document is published material: it never carries a credential, a customer row, a real contact detail or an internal host that is not already public in the repository.
- A security report names the class of issue and the location, not a working exploit against a live system (`security-review`).
- A document that describes an unauthenticated entry point is a map; keep it accurate rather than removing it, because `docs/security/non-db-api-endpoints-and-trust-boundaries.md` is what a reviewer checks a new endpoint against.
- Retention and deletion rules live in `data-lifecycle-and-privacy`; a document that quotes personal data is a copy that a deletion does not reach.

## Testing and validation

| Change | Runs |
|---|---|
| Any Markdown added, moved or renamed | `pnpm run check:docs` |
| A document stating a migration range or table count | `pnpm run check:db-counts` |
| A skills table or skill change | `node scripts/generate-skills-index.mjs`, then `pnpm run check:skills-index` |
| A skill naming a script, table or path | `pnpm run check:skill-refs` |
| A generated file | The generator, and the check that guards it |

Report the command and its output. "Documentation updated" without the check is a claim, and `check:docs` is the cheapest one to make true.

## Definition of done

- The change edits the canonical document, or adds one and says why the subject had none.
- Every claim about the tree is dated or carries the command that shows it.
- A superseded body is marked historical and points at its replacement, not deleted.
- `docs/README.md` lists the new document, and `pnpm run check:docs` is clean.
- No generated file was hand-edited; the generator was run instead.
- What remains unverified, or unchecked, is written down rather than left implicit.

## Related skills

`decision-records` for the decision log itself, `skill-maintenance` for the skills and their index, `research` for how an external fact is sourced and dated, `backend-api` for the API contract's content, `database-migrations` for the migration ledger a document describes, `wayfinder` for the phase evidence a report records.
