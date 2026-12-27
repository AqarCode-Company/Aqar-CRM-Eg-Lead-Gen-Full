# Workspace spacing and the token layer

This page is the reference the `frontend-design` skill points at. It absorbed the older spacing
notes rather than sitting beside them, and it now describes the token layer, the primitives, the
shell regions and the two guards as they actually ship.

## The scale

`packages/design-tokens/tokens.css` holds every literal value in the product. Spacing is
`--space-1`..`--space-8`:

| Token | Value | Used for |
|---|---|---|
| `--space-1` | 4px | inside a label/value pair, a badge, a tight control row |
| `--space-2` | 8px | between dense rows, sidebar padding, a control's inline padding |
| `--space-3` | 12px | between adjacent controls or columns, a nav item's inline padding |
| `--space-4` | 16px | between page regions (`--page-gap`), inside a card (`--card-padding`), the content frame |
| `--space-6` | 24px | a large gap inside a card |
| `--space-8` | 32px | large separations, the footer block |

Tailwind steps 1, 2, 3, 4, 6 and 8 are the same numbers, so `p-4` and `var(--space-4)` are one
decision written two ways. A step outside that set - `p-5`, `gap-7`, `mt-9` - is not on the scale and
the style-layer guard fails it in a screen.

Use logical start/end so the layout follows Arabic and English.

## What else the token file owns

Colour (surface, foreground, muted, border, accent/primary with their `-text` variants, and the
semantic tones), radius (`--radius`, `--radius-card`, `--radius-input`, `--radius-shell`), border
width, type per script (size, leading, weight, tracking, `--font-arabic`, `--font-latin`), shadow,
z-index, and the shell region tokens (`--shell-gutter`, `--shell-footer-block`, `--shell-footer-gap`,
`--sidebar-width`, `--sidebar-width-collapsed`).

A fill token is not a text token. `--accent` on the canvas measured 3.27:1; `--accent-text` exists
for exactly that and is what the browser audit requires.

## The page kit

`packages/ui/src/styles/primitives.css` builds every layout from those names. A screen composes it:

- `crm-page-stack` puts one gap, `--page-gap`, between the regions of a page. The regions, their order
  and their components (`@aqar/ui/workspace`) are in the `frontend-design` skill, "The page anatomy".
- `crm-panel` sets regular card insets and section gaps; `SectionCard` is the component for it. A
  `DataCard` reaches the card's edges, so a table or a record list needs no wrapper.
- `crm-summary-grid` fits the number of cards it is given: two across on a phone, six as two rows of
  three on a tablet, one row on a desktop.
- `crm-grid-2`, `crm-grid-3`, `crm-grid-4`, `crm-grid-5` and `crm-grid-6` share equal-width tracks
  and one gap. Choose the component that fits the content, not one based on how many items happen to
  be loaded.
- `crm-form-rows` gives direct `FormField` children the same label and control widths. Phone widths
  stack the labels. `crm-control-compact` handles short numeric values. Long single inputs can stay
  stacked to use the whole row.
- `crm-fact-list` and `crm-fact-row` keep labels and values together. In a row, put the label first,
  then the value.
- `crm-uniform-table` gives two-line rows a consistent rhythm. Use `crm-cell-line` where long values
  could stretch a row. Put a wide table or tab strip in its own horizontal scroller; the workspace
  shell scrolls vertically only.

Check desktop and phone widths with the longest labels, an error row, and the last scrollable
control.

## The shell regions

The `(app)` route-group layout adds the authenticated workspace shell to signed-in screens.
Public legal routes remain outside `(app)` and use `LegalShell` / `PublicShell`; they are not
bare pages. Both shell variants share `ShellFrame`, while the public variant supplies its own
public navigation and footer.

`packages/ui/src/shell/ShellFrame.tsx` writes the outer landmark structure once: a sidebar column
and a content column with a header, one scrolling `<main>`, and (when enabled) a footer row.
Workspace screens render inside that main landmark and must not add another nested `<main>`;
use a `<div>` or semantic sectioning elements such as `<section>` for page content. Measured in
the browser, every region lands on the scale: header `8/12` padding with an `8` gap, content
frame `16` padding and `16` gap, sidebar `8` all round, a nav item `8/12` with a `12` gap,
the footer `4/12` with a `16` gap, a card `16` or `24`.

A screen never paints a header, a nav or a footer of its own. Those belong to its wrapper; the
`(app)` route group adds the authenticated workspace shell. Sign-in and bootstrap routes stay
outside it. Public legal pages also stay outside `(app)`, but use `LegalShell` / `PublicShell`
rather than rendering bare.

## The guards

- `scripts/check-style-layer.mjs` (`pnpm check:style`, and inside `pnpm build`) fails a hand-picked
  or literal value outside `tokens.css`, an inline style that is not a custom property, a raw form
  control or table outside the primitives, a raw column grid in a feature screen, type written
  where it is used, a face declared but missing from `public/fonts`, a locale that does not pin
  Latin digits, a spacing count above the file's entry in `scripts/style-layer-baseline.json`, and
  a scope that matches no file.
- The rendered spacing guard: `scripts/a11y/audit.mjs` measures the computed padding and margin of
  each shell region, the card and the action row in a real browser; `scripts/a11y/gate.mjs` fails a
  value outside the scale, a required region it did not find, and an optional region that no page in
  the run had. The scale is parsed out of `tokens.css`, so the guard cannot drift from the tokens.
- The sign-in screen has its own pass, because it has no shell regions to measure and used to be
  skipped entirely: the one screen every reader passes through was the one nothing measured, which
  is how a card padded at 28px shipped. `LoginScreen` marks five regions with `data-a11y-auth` -
  `card`, `form`, `field` (each label and input pair), `submit`, `footer` - and the audit measures
  them on the signed-out route. All five are required: a region the page does not carry is a
  finding, not a skip.

## The sign-in screen

Sign-in is not a workspace screen: it renders before a session exists, so it has no header, no
sidebar, no footer and no breadcrumb. `packages/ui/src/auth/AuthShell.tsx` writes that layout once -
the brand lockup, the card, the product line, centred - and `@aqar/auth`'s `LoginScreen` renders the
form inside it, so a `/login` route and a gate that finds no user get the same screen. A shell host
steps aside when nobody is signed in, and `tests/auth-outside-the-shell.test.ts` fails a host that
keeps rendering its chrome around the form.

When a guard fails, fix the screen. An exception is a line in the baseline carrying the reason and
an exit condition, and the number may only go down.
