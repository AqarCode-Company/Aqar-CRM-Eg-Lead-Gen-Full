# Skill reference check

- **Status:** Built on 2026-12-23. Designed and measured on 2026-12-22.
- **Audience:** whoever picks up the command-versus-tree gap recorded in
  [skill-improvements](skill-improvements.md) on 2026-12-21.

Built as designed, with three corrections the build found: the Arabic skills needed Arabic
context markers (the survey only listed English ones, and `devops-vercel`'s Arabic copy names a
switchover target in Arabic), a heading that announces targets or anti-patterns marks every line
under it rather than the heading line alone, and a `crm.<extension>` token such as `crm.ts` is a
file name rather than a table. Measured on the build run: 86 files in scope, 162 script names, 27
script files, 164 table references and 1051 path references; zero failures and eight baselined path
warnings, all of them `loadtest/results/` and the example record inside it. The one stale reference
the survey left open was `frontend-design`'s Arabic copy naming `src/styles`, corrected here.

A skill tells an agent to run `pnpm <script>` or read a path. Nothing in CI proves that
script or that path still exists, so `check:skills-index` and `check:docs` both pass while a
skill points at something the tree no longer has. This is the design for the check that
closes that gap, with the numbers from a full measurement of the tree so it can be built
cold without redoing the survey.

## What was measured

Every backticked token in the skill files, `AGENTS.md` and `docs/agents/*.md`, tested
against the tree on 2026-12-22: 843 candidate references, 750 of them outside the environment
class that is discarded below. The survey ran on the 33 skill pairs the tree carried that
morning; the scope it must cover on this tree is 39 English and 39 Arabic skill files plus
`AGENTS.md` and the eight `docs/agents/*.md` files - 87 files - which adds candidates but no new
class.

| Class | Candidates | Resolve | Fail | Raw noise |
|---|---|---|---|---|
| `pnpm <script>` and `pnpm run <script>` | 49 | 49 | 0 | 0% |
| `node scripts/<name>.mjs` | 12 | 12 | 0 | 0% |
| Repository path | 637 | 608 | 29 | 4.6% |
| `crm.<table>` | 52 | 52 | 0 | 0% |
| ALL_CAPS token read as an environment variable | 93 | 45 | 48 | 52%, and not a real class |

The 29 path failures, classified by hand:

- **16 in `docs/agents/skill-improvements.md`.** It is a history: it quotes paths that were
  later corrected and line numbers from before the rule against them. A log is not an
  instruction and must never be scanned.
- **3 deliberate negatives**, all of the form "there is no `docs/adr/` and none is to be
  created".
- **1 template**: `db/migrations/NNNN_description.sql`.
- **9 real stale references in four skills** at the time of the survey: `src/i18n/ar.json` and `src/i18n/en.json` in
  `arabic-ux-content` (they live under `packages/i18n/src/`); the
  `src/styles/tokens.css` and `src/styles/primitives.css` pair in `arabic-ux-content`,
  `prototype` and `web-design-guidelines` (the token file is
  `packages/design-tokens/tokens.css`); and `docs/database/current-state-assessment.md` in
  `database-migrations` (that document is under `docs/architecture/`).

  Eight of those nine have since been corrected on `main`: the four skills now name
  `packages/i18n/src/*.json` and `packages/design-tokens/tokens.css` with
  `packages/ui/src/styles/primitives.css`, all of which exist. What remains is
  `docs/database/current-state-assessment.md` in `database-migrations`, in both languages; the
  document is `docs/architecture/current-state-assessment.md`.

The environment class is discarded as shaped: `TOKEN_SCOPES`, `WRITE_RELATIONSHIPS`,
`APPLY` and `GRANT` are symbols and SQL keywords, not variables. If it is kept at all, a
token counts only when it also appears in `.env.example` or a workflow `env:` block.

## The check

`scripts/check-skill-references.mjs`, run as `pnpm check:skills-refs`, in the `verify` job of
`ci.yml` beside `check:skills-index`. Node only, no dependencies, no network. The 87 files in scope
cost well under a second: a full extraction pass over all of them measured 0.04 s on 2026-12-22.

- **Scope:** every `.agents/skills/*/SKILL.md` and `SKILL.ar.md`, `AGENTS.md`, and
  `docs/agents/*.md` except `skill-improvements.md`.
- **Extraction:** only inside backticked spans and fenced blocks, never prose.
- **Classes:** script name against `package.json` (the root, and the app's own when the line
  names an app or a filter); script file against `git ls-files scripts/`; path against
  `git ls-files`, including directory prefixes; `crm.<table>` against `db/migrations/*.sql`.

## Keeping it from crying wolf

1. **Never scan the log.** Removes 16 of the 29.
2. **Skip a hit whose line carries a context marker**: `target`, `after #`, `proposed`,
   `will`, `planned`, `not yet`, `does not exist`, `no longer`, `used to`, `previously`,
   `transitional`, `instead of`, `do not`, `never create`, `anti-pattern`, `old`, or a past
   date. Removes the deliberate negatives and any honestly labelled target path.
3. **Skip token shapes that are not references**: anything containing `<`, `>`, `*`, `NNNN`,
   `…`, `#`, a space, or a trailing `:NN` line number. Removes the template and the old
   `file.ts:42` citations.
4. **Two severities, one gate.** Fail on script names, script files and tables: 113
   candidates, zero failures measured, and each one breaks an agent on its first command.
   Warn on paths and environment tokens, printed as `file:line token`, with the count held in
   `scripts/check-skill-refs-baseline.json` - the same ratchet as
   `style-layer-baseline.json`: a new warning fails, an existing one may only go down, and
   every entry carries a reason and an exit condition.
5. **Empty scope fails by name**, per the rule in `testing-quality`: zero skills read, zero
   script names, or zero paths extracted is a broken run, not a clean one.

Expected false-positive rate after these filters: 0% on the failing classes and about 1.4% on
paths, where all nine remaining are genuine. The residual risk is a new legitimate target
path written without a marker word; that arrives as a warning, and one baseline line with a
reason silences it.

## Proving it fails

`tests/skill-references.test.ts`, four fixtures: a valid skill naming an existing script and
path, which passes; a skill naming `pnpm run no-such-script` and `src/does/not/exist.ts`,
which fails and names both; a line marked `target:` naming a path that does not exist, which
passes; and an empty skills directory, which fails by name. Watched fail before it is
trusted.

## Ordering

Fix the nine stale references first, then land the check with an empty baseline. A guard that
ships with nine exceptions teaches the wrong habit on its first day.

## What it cannot do

It does not know whether a script still does what the skill says, whether a threshold is
still the right number, or whether a path exists on a branch that has not merged. It is a
reference check, not a semantic one. Say so in the script header so nobody trusts it for
more than it proves.
