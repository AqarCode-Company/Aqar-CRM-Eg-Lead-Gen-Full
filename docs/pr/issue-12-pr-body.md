# #12 — Keyboard and screen-reader audit: the record, the fixes, and the coverage

Closes #12.

This is an audit of the running product, not a review of the source. It ran against the local rig
(`scripts/rig-up.sh`), signed in through the real login form, and drove a real Chrome through every
route in the app. The record is in `docs/a11y/a11y-audit.json` and `docs/a11y/a11y-audit.md`, with JPEG
screenshots at 1440 and 375 for every route in `docs/a11y/screens`.

## What the audit does

`bun run audit:a11y` (`scripts/a11y/audit.mjs`), one command, 39 screen passes:

- **axe-core** on every route, WCAG 2.0/2.1 A and AA plus best-practice, in Arabic/RTL, in
  English/LTR, and in the light theme.
- **Page-level overflow** at 320, 375, 768, 1024, 1280 and 1440, naming the widest offending element
  when there is one.
- **A keyboard walk**: the first 30 Tab stops per screen, in order, with whether each stop draws a
  visible focus ring and whether anything focusable sits inside `aria-hidden`.
- **The accessibility tree**: interactive nodes with no accessible name, by role.
- **Touch targets** under 24x24 CSS pixels.
- **Dialogs**: focus moves in, Tab stays inside, Escape closes and returns focus to the opener.
- **The Kanban board without a drag**: the advance-stage control exists and is reachable by Tab.
- **Reduced motion**: no CSS transition above 300ms when the preference is set.
- **Rendered translation keys**: any text that is still a catalogue key, or a bare dotted identifier
  that looks like one.

## Before and after, per rule

Measured on the same 39 passes.

| Rule | Impact | Before | After |
| --- | --- | --- | --- |
| `label-content-name-mismatch` | serious | 114 nodes, 38 screens | 0 |
| `color-contrast` | serious | 105 nodes, 38 screens | 0 |
| `button-name` | critical | 40 nodes, 11 screens | 0 |
| `aria-progressbar-name` | serious | 9 nodes, 3 screens | 0 |
| `nested-interactive` | serious | 3 nodes, 3 screens | 0 |
| `heading-order` | moderate | 9 nodes, 9 screens | 0 |
| `region` | moderate | 8 nodes, login | 0 |
| `landmark-one-main` | moderate | 1 node, login | 0 |
| Rendered translation keys | n/a | see below | 0 |
| Page overflow, six widths | n/a | 0 | 0 |
| Dialog focus trap and Escape return | n/a | pass | pass |
| Kanban operable without a drag | n/a | pass | pass |
| Reduced motion | n/a | pass | pass |

## The defects behind those numbers

1. **Every custom dropdown was unnamed.** `Select` renders a `button role="combobox"`, and a combobox
   never takes its name from its content. `FormField` was already handing down an `aria-labelledby`,
   and the component dropped it. All 26 selects on the core screens announced as an unnamed combobox:
   a screen-reader user could open the filter but not know what they were filtering. The component
   now forwards the label, and the three selects that sit outside a `FormField` (the board card's
   stage, the two campaign step selects) carry their own names.
2. **The Kanban card's controls had no text.** The card is a focusable `role="button"` containing
   icon-only buttons with `aria-label` on the wrapper only. The controls now carry their names, the
   card keeps its focusable role and its drag behaviour, and the keyboard advance path the audit
   exercises still works.
3. **Four progress meters announced only "progress bar".** `Progress` now requires a `label`, so a
   new call site cannot ship unnamed.
4. **A data value rendered as a translation key.** `website_status` is a text column; seven companies
   in the rig database carry the value `has`, and the value was interpolated straight into `t()` at
   nine call sites. The screen printed `companies.websiteStatuses.has` where a label belongs.
   `websiteStatusLabel` (`src/lib/companyLabels.ts`) maps anything the catalogue does not know to
   "unknown", with a unit test for `has`, `null`, `undefined` and a non-string.
5. **The light theme was not readable.** Coloured text (accent, success, warning, error, info) was the
   fill token used as text, which measures 2.7–3.8:1 on light surfaces. Text variants derived from
   the same hues, darkened until each measures at least 4.6:1 against the darkest light surface text
   can land on, are used only where a colour is set as text. **The fill tokens are untouched**: chips,
   buttons and fills look exactly as they did, and nothing in the dark theme moves.
6. **The sidebar group titles measured 2.87:1** at 11px. Full-strength muted foreground, same size,
   decided on a before/after crop at 3x.
7. **The brand link, the language toggle and the search trigger** had accessible names that left out
   their own visible text.
8. **`FilePicker` was a focusable `role="button"` wrapping a file input** (nested interactive
   controls). The visible area is the button now; the input is a sibling.
9. **The login screen had no `<main>` landmark**, and two empty states and the Jobs sections started
   the heading outline at `h3`.

## The automated coverage

- `tests/a11y-static.test.ts`, seven rules that run on every pull request without a browser: image
  `alt`, no click handler on a bare `div`/`span`, no positive `tabindex`, `outline-none` always paired
  with a visible focus style, coloured text always through its `-text` variant, every progressbar
  named, and the audit script wired into `package.json`. A deliberate exception has to write
  `a11y-ok: <reason>` in the source, so it argues for itself in review.
- `Progress` requires `label` and `EmptyState` takes a heading level, so two of the defect classes are
  now type errors rather than review comments.
- `bun run audit:a11y` is the browser pass. It needs the rig, so it is documented rather than wired
  into the pull-request workflow: it takes about seven minutes and needs Chrome, Postgres and the
  Auth emulator. Run it before a release, or on a schedule.

## What is still open, and why

- **281 touch targets under 24x24.** 156 of them are the table's "عرض التفاصيل" control at 74x21.
  WCAG 2.2 AA asks for 24x24. Raising it changes row density on every table, which is a design
  decision for the owner, so it is reported with the count rather than changed tonight.
- **The focus-ring heuristic over-reports.** It reports the skip link (20 screens) and the brand link
  as drawing no ring. Both do show a visible change on focus (border and background for the skip
  link, the platform outline for the brand link) that the heuristic does not model. Named here so the
  number is not read as 44 defects.
- **14 unnamed nodes in the English passes only**, found in the accessibility-tree walk rather than by
  axe. They do not appear in the Arabic passes, so they are worth a look when the English screens are
  next touched.

## How to reproduce

```bash
bun install --frozen-lockfile
scripts/rig-up.sh            # app on :3000, auth emulator, seeded workspace
bun run audit:a11y           # writes docs/a11y/a11y-audit.json and .md, and the screenshots
bun run test -- tests/a11y-static.test.ts
```
