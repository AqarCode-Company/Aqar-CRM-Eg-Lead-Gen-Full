---
name: frontend-design
description: Plan or substantially reshape a user-facing workflow, page, or component with an explicit product and visual direction, inside this repository's token and primitive system.
---
# Frontend Design

## Purpose and scope

Owns the visual and interaction direction of a screen: hierarchy, layout, density, states and how it behaves in both directions and at every width. It does not own the words (`arabic-ux-content`), the accessibility review (`web-design-guidelines`), or the journey the screen serves (`frontend-product-flow-architect`).

## When to activate

- Designing a new screen, panel, dialog or empty state.
- Substantially reshaping an existing one.
- A screen is hard to read, dense, or ambiguous at a glance.
- Adding a component that the design system does not yet have.

## Current state

The design system is enforced, not suggested. These are the paths that exist today; the older
`src/styles` and `src/components/ui` locations are transitional re-exports and must not be extended.

- **Tokens.** `packages/design-tokens/tokens.css` is the only file allowed to hold a literal value.
  Its groups: colour (surface, foreground, muted, border, accent/primary with their `-text`
  variants, semantic tones), spacing `--space-1`..`--space-8` (4, 8, 12, 16, 24, 32), radius
  (`--radius`, `--radius-card`, `--radius-input`, `--radius-shell`), border width, type (per-script
  size, leading, weight and tracking, plus `--font-arabic` and `--font-latin`), shadow, z-index, and
  the shell region tokens (`--shell-gutter`, `--shell-footer-block`, `--sidebar-width`).
- **Primitives.** `packages/ui/src/styles/primitives.css` builds every layout from those names, and
  `@aqar/ui` exposes the components through explicit subpaths (the full map is in
  `packages/ui/package.json`; most live under `@aqar/ui/primitives`, `@aqar/ui/controls` and
  `@aqar/ui/layout`): `Card`/`CardHeader`/`CardContent`/`CardFooter`, `Button`,
  `IconButton`, `Input`, `Textarea`, `Select`, `DatePicker`, `SearchInput`, `Checkbox`, `Switch`,
  `SegmentedControl`, `DropdownMenu`, `Dialog`, `ConfirmationDialog`, `Table`, `Pagination`,
  `Badge`, `StatusPill`, `Progress`, `Separator`, `EmptyState`, `LoadingState`, `ErrorState`,
  `FormField`, `FileInput`, `PageHeader` with `PageHeaderActions` and `PageHeaderBadge`, `TabNav`,
  `Tooltip`, `WebsiteLink`, `ToastProvider`, and the page kit classes `crm-page-stack`,
  `crm-page-header`, `crm-panel`, `crm-card`, `crm-grid-2`..`crm-grid-6`, `crm-form-rows`,
  `crm-fact-list`, `crm-uniform-table`.
- **The shell.** `packages/ui/src/shell`: `ShellFrame` (the frame, `ShellFooter`, `ShellBrand`),
  `AppShell` (header, sidebar, footer, mobile drawer, skip link - all parameterised),
  `ShellLocaleSwitch`, and `nav.ts`, the single navigation table: three groups and 19 items in
  legacy order, where each item names the application that owns its screen
  (`docs/architecture/migration/feature-inventory.md`) and `SERVED` decides which host answers it
  today. `docs/migration/app-shell-audit.md` is the inventory behind it.
- **The boundary.** Each app keeps its providers in the root `layout.tsx` and puts the shell in an
  `(app)` route group. Sign-in, sign-out, the bootstrap routes and the public legal pages live
  outside that group and render with no header, no sidebar and no footer. A route added at `app/`
  is bare by default; moving it into `(app)` is the deliberate act that gives it the shell.
- **The guards.** `scripts/check-style-layer.mjs` (`pnpm check:style`, and inside `pnpm build`), and
  the rendered-DOM spacing pass in `scripts/a11y/audit.mjs` with its gate in `scripts/a11y/gate.mjs`.
- Arabic is the default document (`lang="ar" dir="rtl"`), with the Arabic semibold face preloaded
  for the shared page title.
- `docs/engineering/spacing.md` is the lookup page for the scale, the page kit, the shell regions and both
  guards. This skill is the workflow that uses them; that page is the reference you quote from.

## Required investigation

1. Read `packages/design-tokens/tokens.css` and `packages/ui/src/styles/primitives.css` before
   designing: the answer is usually an existing name.
2. Read the module under `packages/ui/src` that matches the subpath map in `packages/ui/package.json`
   (`Primitives.tsx`, `Controls.tsx`, `Layout.tsx`, and `index.ts` for the root exports) for a
   component that already does this; extending one preserves its responsibility, duplicating it
   splits the system.
3. Read `packages/ui/src/shell` and the feature folder that owns the closest screen, so the new
   screen inherits the shell rather than inventing one.
4. Read `scripts/style-layer-baseline.json`: if the screen you are changing is listed, that is why
   it looks different, and its count may only go down.
5. Check the guard suite for what it already asserts about this area's rendering.

## Engineering principles

- **Start from the real CRM task, audience and current design system.** A screen is dense because the work is dense, not because density looks serious.
- **Hierarchy before decoration.** One primary action, one primary number, one place to look first.
- **The system is the style.** A new literal is a change to `tokens.css` with a name, not a value in a component.
- **Design the states, not the happy path.** Loading, empty, error, success, validation, disabled, focus and narrow screen are the screen.
- **Arabic first.** The layout is designed in RTL and then verified in LTR, not the reverse.
- **Avoid decorative defaults and invented property or market claims.** No placeholder chart, no fictional metric, no market number that came from nowhere.

## Implementation guidelines

**Direction and layout.** Set the direction at the shell, use logical properties in primitives, and mirror only what must mirror (chevrons, progress, back arrows). A table, a form and a chart each need their own RTL check.

**States.** Loading is a skeleton with the final dimensions, not a spinner over an empty box. Empty names the next action. Error says what failed and what to do. Disabled explains why. Focus is visible on every interactive element.

**Density.** A CRM table earns its row height from what a person reads at a glance: the name, the stage, the amount, the next date. Everything else is a detail view, a drawer or a column the user adds.

**Composition.** Choose the container from the task: a page for a long-lived objective, a drawer to keep the list in view, a dialog for a destructive or high-impact confirmation, a section for context. `frontend-product-flow-architect` owns the criteria.

**New components.** Add the primitive first, with its states and its RTL behaviour, then the screen. A component that exists only inside one screen is a screen detail, not a system component.

**Verification.** When a browser is available, inspect desktop and mobile, keyboard focus, contrast, reduced motion, RTL and LTR; only claim checks actually performed.

## The shell, and the rule that keeps it one shell

- **Regions.** `ShellFrame` writes the skeleton once: a sidebar column and a content column of three
  rows - the header, the one scrolling `<main id="crm-main">`, and the footer. The footer is a row
  of the grid, not the last child of the scroller, which is what keeps it on the window's bottom
  edge on a short page and out of the content on a long one.
- **One navigation.** `packages/ui/src/shell/nav.ts` holds the legacy sidebar - three groups, 19
  items, legacy order - and every host renders that one table. Each item names its owning
  application and its path; `SERVED` is the single answer to who answers it today, so a route that
  has not migrated still links to the legacy app and no item is ever a dead link. Adding a route to
  `SERVED` is what moves an item; do not fork the table per app.
- **One item per screen.** Nothing appears twice. The legacy host renders the table as callbacks
  (its routes are state); the Next apps render it as links, with cross-app targets resolved through
  `NEXT_PUBLIC_APP_URL_<SLUG>` and the local development ports as the fallback.
- **`aria-current` only where it is true.** An item is marked as the current page only inside the
  application that serves it; everywhere else it is an ordinary link to another application.
- **The `(app)` boundary.** The shell wraps authenticated screens only. Sign-in, the bootstrap
  routes and the public legal pages sit outside the group, because a shell around a sign-in form is
  chrome the visitor has not earned.
- **A screen never paints a `<header>`, `<nav>` or `<footer>` of its own.** The frame owns them, and
  a second one is a second product. Header controls that depend on data (search, notifications,
  theme, quick-add) are slots the host fills - `headerSearch`, `headerActions`, `sidebarActions` -
  not a second header.
- Per-app differences belong to the information architecture, not the visual language: two apps may
  show different information; they may not look like two products.

## The guards, and what to do when one fails

Two guards, and both are part of the deliverable rather than an obstacle to it.

**`scripts/check-style-layer.mjs`** - run it with `pnpm check:style`; it also runs inside
`pnpm build` and in CI. It reads `src/`, `packages/ui/src` and every `apps/<app>/app` and
`apps/<app>/features` directory, and it fails on:

- a hand-picked value in brackets - `[14px]`, `[#fff]` - a `rgb()`/`oklch()` call, or a hex colour,
  anywhere outside `tokens.css`;
- an inline `style` that sets anything other than a `--custom-property`. The one exempt file is
  `packages/ui/src/Tooltip.tsx`, a floating element whose position is measured at runtime;
- a raw `<input>`, `<select>`, `<textarea>`, `<form>` or `<table>` outside the primitives;
- a raw column grid (`grid-cols-*`) in a `src/features/` screen - use `<Grid columns={n}>` so the
  screen collapses like the rest (the rule is gated to `src/features/`; `apps/<app>` screens are
  not covered yet);
- type written where it is used: `font-sans`/`font-serif`, a weight outside 400/500/600/700, a size
  outside `3xs`..`2xl`, a numeric `leading-*` (gated to feature/UI files under `src/` or
  `packages/ui/src`), a leading outside the named steps, or a
  `leading-[…]`/`tracking-[…]`/`font-[…]` that is not a token read;
- a date or a figure formatted in a locale that does not pin Latin digits (`-u-nu-latn`);
- a face declared in `tokens.css` with no file in `public/fonts`, or a Google Fonts host in
  `index.html`;
- a spacing utility in a screen above the count recorded for that file in
  `scripts/style-layer-baseline.json` - the ratchet, which may only go down;
- a scope that matches no file at all, because a guard over an empty set is green about nothing.

**The rendered spacing guard** - `scripts/a11y/audit.mjs` measures the computed padding and margin
of every shell region, the card and the action row in a real browser, on the legacy app and on each
audited app, and `scripts/a11y/gate.mjs` fails any value outside `--space-1`..`--space-8` and any
required region it did not find. A region marked optional may be absent from a page, but a run that
never finds it anywhere fails: that is a selector matching nothing. The scale is parsed out of
`tokens.css`, so there is one scale and the guard cannot drift from it.

**When a guard fails, fix the screen, not the guard.** The only way to record an exception is a
line in `scripts/style-layer-baseline.json` carrying the reason and an exit condition, and the
number may only go down; a new exception is a decision to argue in review, not a way to land.

## Adding a screen, in the order the work actually happens

1. Find the owning application and its route in `docs/architecture/migration/feature-inventory.md`,
   and the path the migration keeps - the legacy URL, not an app-prefixed one.
2. Put the route inside the app's `(app)` group so it renders in the shell, and add it to `SERVED`
   in `packages/ui/src/shell/nav.ts` if it is one of the navigation's screens.
3. Compose the page from the page kit and the primitives: `crm-page-stack` for sections,
   `PageHeader` when the title shares a row with actions, `crm-panel` or `Card` for insets,
   `crm-grid-*` for columns. Every value you need should already have a name in `tokens.css`.
4. If a component or a value is missing, add it to `packages/ui` or to `tokens.css` first, with its
   states and its RTL behaviour, then use it. A component that exists only inside one screen is a
   screen detail, not a system component.
5. Design the states the screen actually produces: a loading skeleton at final dimensions, an empty
   state that names the next action, an error that says what failed, a disabled control that
   explains why, and visible focus.
6. Run `pnpm check:style` and the audit; when a browser is available, inspect desktop and phone,
   RTL and LTR, keyboard focus, contrast and reduced motion. Claim only the checks you ran.

## Anti-patterns

- A styling literal in a screen, which the style-layer guard will fail.
- A second button, table or dialog that duplicates one in `src/components/ui`.
- A spinner where a skeleton belongs.
- An empty state that says "no data".
- Designing in LTR and mirroring at the end.
- A chart with invented data in a design proposal.
- A hover-only affordance with no keyboard or touch path.
- Claiming a browser check that was not run.

## Security considerations

- A screen must not reveal a value the caller may not see; hiding it in the UI is not the control (`tenant-boundaries`).
- Destructive and high-impact actions need an explicit confirmation whose wording says what will happen.
- A design proposal that shows real customer data is a data-handling decision; use synthetic content.
- Do not design around a permission the product does not enforce; the check belongs on the server first.

## Testing and validation

- `pnpm check:style` after any layout or token change; a new literal fails until it is a named token.
- `pnpm audit:a11y` for the browser pass on the covered routes, with the visible failure reason recorded.
- The unit suite, because the guard file asserts the shell's rendering behaviour and the Arabic font preload.
- A visual check at desktop and mobile width in both directions, described in the report: what was inspected, what looked wrong, what changed.

## Definition of done

- Every value comes from a token, every layout from a primitive, and the style guard passes.
- All states are designed: loading, empty, error, success, validation, disabled, focus, narrow.
- Both directions were checked, Arabic first, and the report says what was inspected.
- No invented data, no decorative default, no second copy of an existing component.
- Accessibility behaviour is preserved or handed to `web-design-guidelines` for review.

## Related skills

`arabic-ux-content` for the copy and direction rules, `web-design-guidelines` for the accessibility review, `frontend-product-flow-architect` for the journey, `react-best-practices` for the implementation, `performance-and-seo` for what the page costs.
