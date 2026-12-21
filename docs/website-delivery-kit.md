# The website delivery kit

The kit is what AqarCode hands a builder when a client buys a website: the tiers and what each one
buys, the structure a stack starts from, one skill per discipline, the errors that discipline is
known to hit, and a prompt generator that puts the chosen combination into one prompt. It lives in
`packages/commercial-catalog/`. Its `kit.export.json` is the shared source of truth consumed by the legacy app and Commercial Hub.

The export is the source of truth. Every sentence the screens show, every price, every error and
every count is read from that file, so updating the kit is replacing one file. Nothing in the
screens restates its content, and no price is written anywhere in `src/`.

## The prompt generator

`WebsitesView.tsx` renders three pickers above the prompt: the tier, the stack and the builder, and
one checkbox per add-on. The prompt is `buildPrompt()` from `websitesData.ts`, called with what is
selected:

| Picker | Default | What it does |
|---|---|---|
| Tier | The first tier in the export | Chooses the tier line: its Arabic name, its page range and its duration |
| Stack | The selected tier's own `stack_id` | Chooses the stack line; freely changeable after the tier sets it |
| Add-ons | None | Only the add-ons the export says apply to the selected tier are offered, and each one selected adds its name |
| Builder | The first builder that carries an error in this discipline | Chooses the tool line and the builder's own known failures |

Two rules keep the prompt honest:

- A design-only tier (`tier:t0-design`) has no `stack_id`. The stack picker is disabled and the
  prompt carries no stack line, because there is no build to put on a stack.
- When the selected discipline's `applies_to_stack_ids` does not include the selected stack, a
  warning appears beside the prompt. The prompt is still generated: the pair is the user's choice,
  and the warning is the screen's job, not a silent correction.

Changing the tier clears the add-ons and moves the stack to the new tier's own stack, the same way
the quote builder clears add-ons when the tier changes.

### Direction

The prompt is Arabic with Latin labels, paths, numbers and guard sentences inside it, so one direction for
the whole block cannot be right for both halves. The block reads right to left, and `promptLines()` in
`websitesData.ts` isolates every Latin run (and every backticked fragment) as its own left-to-right unit
before the screen renders it. That is what keeps a page range reading `15-20` instead of `20-15` and what
keeps the parentheses in the out-of-scope line around the phrase they belong to. A bullet line becomes a
list item with its marker on the right rather than a hyphen inside the sentence. The isolate characters
are invisible and never leave the screen: the copy button copies the raw prompt.

## The stacks screen

The **الستاكس** tab renders, for each stack, its `why_ar` and then its `structure` list: the folder
tree the build starts from, one line per path, monospaced and left to right so the alignment of the
arrows survives. `astro-static` has 9 entries, `next-supabase` 10 and `next-supabase-pay` 8.

## The five skills

The export gives every discipline a `skill_md` path, and those paths are real files in this
repository:

| Discipline | File | Known errors carried |
|---|---|---|
| Frontend | `skills/frontend/SKILL.md` | 9 (7 of them the discipline's own, 2 from a builder) |
| Backend | `skills/backend/SKILL.md` | 3 |
| Database | `skills/database/SKILL.md` | 5 |
| DevOps | `skills/devops/SKILL.md` | 30 |
| Testing | `skills/testing/SKILL.md` | 2 |

Each file carries that discipline's scope-in, scope-out, rules and handoff, plus the errors the
export's `error_libraries.by_discipline` lists for it, with the symptom, the cause, the fix and the
guard that the prompt hands the builder. The files are generated from the export rather than written
by hand, so the count in a file and the count on the screen cannot disagree. Regenerating them after
a kit update is a rewrite of the same five paths; nothing else in the repository refers to them.

## What it deliberately does not do

- It does not price anything. The tiers, the add-ons and the quote stay in `pricing.ts`,
  `QuoteBuilder.tsx` and the published catalogue behind `/api/db/website-pricing-public`.
- It does not rename or restructure the export, and it does not add a second copy of any of its
  content.
- It does not publish a prompt anywhere. The generator shows the text and copies it to the
  clipboard; the person who takes it decides where it goes.

## Checks

`npm run check:style`, `npm run check:docs`, `npm run typecheck`, `npm run build` and
`npx vitest run` all pass on this module. `check:docs` reads every markdown file in the repository,
these five included, and fails on an empty file or a broken relative link, so a skill file that
points at something that does not exist stops the build.
