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

## Design research and critique tools

- For material visual or interaction work, load `ui-ux-pro-max` when structured design research, a style/palette comparison, stack guidance, or focused UX references will help. Use its local search data as options and evidence to weigh, not as a replacement for product context.
- Use `impeccable` for a critique, layout/type/spacing refinement, responsive or accessibility audit, or a final craft pass when that scope is requested or clearly useful. Run its `context` once per session and follow the matching playbook before editing UI.
- Keep this repository's system authoritative: `packages/design-tokens` owns literal design values, `packages/ui` owns shared primitives, and existing Aqar patterns and product truth take precedence over generic recommendations. Do not paste generated design systems over the existing tokens or add duplicate CSS/Tailwind styling.
- Treat automated findings as leads. Verify each against rendered behavior and repository guards; distinguish a reproducible defect from a subjective design preference. Do not mass-apply fixes or add ignore rules without a verified reason.
- Design Arabic RTL first and verify English LTR, responsive widths, keyboard states, and reduced motion where applicable. Preserve feature behavior and existing content unless the task explicitly changes them.

## Current state

The design system is enforced, not suggested. These are the paths that exist today. The legacy
`src/components/ui` components must not be extended.

- **Tokens.** `packages/design-tokens/tokens.css` is the only file allowed to hold a literal value.
  Its groups: colour (surface, foreground, muted, border, accent/primary with their `-text`
  variants, semantic tones), spacing `--space-1`..`--space-8` (4, 8, 12, 16, 24, 32), radius
  (`--radius`, `--radius-card`, `--radius-input`, `--radius-shell`), border width, type (per-script
  size, leading, weight and tracking, plus `--font-arabic` and `--font-latin`), shadow, z-index, and
  the shell region tokens (`--shell-gutter`, `--shell-footer-block`, `--sidebar-width`).
- **Primitives and import surface.** `packages/ui/src/styles/base.css`, `packages/ui/src/styles/primitives.css`, and `packages/ui/src/styles/app-base.css` build document defaults, layouts, and Next.js foundation rules from the tokens once. Each app's `app/globals.css` imports `@import 'tailwindcss';`, `@aqar/design-tokens/tokens.css`, `@aqar/ui/styles/base.css`, `@aqar/ui/styles/primitives.css`, `@aqar/ui/styles/app-base.css`, and `@source '../../../packages/ui/src';`; app-specific selectors may remain there, but never redeclare `html`, `body`, `.crm-foundation*`, or unlayered overrides of `@layer base` inside an app stylesheet, and never write a fallback literal for a nonexistent token (e.g., `var(--space-12, 48px)`). What the shared files own is the document and foundation defaults every app needs; a class only that application's screens use stays in that application's stylesheet (commercial-hub's `.proposal-paper`, venture-studio's `.crm-runtime-*`). Import from the package export that owns the component; do not assume every symbol is
  exported by the root `@aqar/ui` entrypoint. The public map is `packages/ui/package.json`:
  `@aqar/ui/primitives` (Button, Card and its Header/Title/Description/Content/Footer parts, Input,
  Textarea, Select, DatePicker, SearchInput, Checkbox, Switch, DropdownMenu, Progress, Separator,
  SegmentedControl, Dialog, ConfirmationDialog, EmptyState, LoadingState, ErrorState, FormField);
  `@aqar/ui/controls` (IconButton, Badge, StatusPill, Pagination, Table and table parts, Skeleton);
  `@aqar/ui/layout` (Page, Section, Panel, PanelCard, Grid, Inset, Stack, Row, Toolbar, FilterBar,
  Alert, Meter, Stat, Meta, FormRows, FactList); `@aqar/ui/workspace` (the page regions: see "The page anatomy");
  `@aqar/ui/data-workspace` (DataPagination, ActiveFilterBar); `@aqar/ui/choice` (Checkbox, Radio, RadioGroup,
  Switch, DateField); `@aqar/ui/form` (Form); `@aqar/ui/file-picker` (FilePicker);
  `@aqar/ui/page-header`, `@aqar/ui/page-header-actions`, `@aqar/ui/page-header-badge`,
  `@aqar/ui/tab-nav`, `@aqar/ui/toast`, and `@aqar/ui/shell` expose their named modules.
  The root `@aqar/ui` entrypoint exports the shell components, PageHeader, Form, TabNav,
  ToastProvider, Tooltip and WebsiteLink.
- **The shell.** `packages/ui/src/shell`: `ShellFrame` (the frame, `ShellFooter`, `ShellBrand`),
  `AppShell` (header, sidebar, footer, mobile drawer, skip link - all parameterised),
  `ShellLocaleSwitch`, and `nav.ts`, the single navigation table: three groups in
  legacy order, where each item names the application that owns its screen
  (`docs/architecture/migration/feature-inventory.md`) and `SERVED` decides which host answers it
  today.
- **The boundary.** Each app keeps providers in its root `layout.tsx`; the authenticated workspace
  shell is added by the `(app)` route-group layout. Sign-in and bootstrap routes stay outside it.
  Public legal routes also stay outside `(app)`, but they are not bare: they use `LegalShell` /
  `PublicShell` and their public header, navigation and footer. A route added directly under
  `app/` receives no workspace shell unless it is placed in `(app)`; inspect its intended public
  or authenticated wrapper rather than assuming it should be unwrapped. Route-level `loading.tsx`
  must declare `'use client';` when importing `@aqar/ui/primitives` or `@aqar/ui/layout`: both
  reach `Primitives.tsx`, which calls `createContext` at module scope, and a Server Component cannot
  hold that call.
  Keep `not-found.tsx` server-only using pure CSS primitive classes (`crm-page-stack`, `crm-panel`)
  and text tokens (`text-[var(--accent-text)]`, never fill tokens like `text-[var(--primary)]`).
- **The guards.** `scripts/check-style-layer.mjs` (`pnpm check:style`, and inside `pnpm build`), and
  the rendered-DOM spacing pass in `scripts/a11y/audit.mjs` with its gate in `scripts/a11y/gate.mjs`.
- Arabic is the default document (`lang="ar" dir="rtl"`), with the Arabic semibold face preloaded
  for the shared page title.
- `docs/engineering/spacing.md` is the lookup page for the scale, the page kit, the shell regions and both
  guards. This skill is the workflow that uses them; that page is the reference you quote from.

## Required investigation

1. Read `packages/design-tokens/tokens.css` and `packages/ui/src/styles/primitives.css` before
   designing: the answer is usually an existing name.
2. Read the matching module and entrypoint named by `packages/ui/package.json` exports. Check
   `Primitives.tsx`, `Controls.tsx`, `Layout.tsx`, `Choice.tsx`, `Form.tsx`, `FilePicker.tsx`,
   and the dedicated page-header, tab-nav, toast and shell exports as appropriate; consult
   `index.ts` only for the root entrypoint. Extend the owning component rather than duplicating it.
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

## The page anatomy

Every signed-in screen is a stack of separate cards, in one order. A reader who learned one list can use every other one. The pieces are in `@aqar/ui/workspace`, and all of them are siblings inside `crm-page-stack`: no card holds the page.

| Order | Region | Component | Leave it out when |
|---|---|---|---|
| 1 | Header: title, one line, one primary action | `PageHeader` | never |
| 2 | Summary: two to six figures that say where things stand | `SummaryGrid` + `SummaryCard` | the screen has no figure worth a decision |
| 3 | Search, filters, sort, view switch | `FilterCard` | the list cannot be narrowed |
| 4 | The records | `DataCard` around a `Table` or a `RecordList` | the screen is a form or a report |
| 5 | Where in the list the reader is | `DataPagination`, or `LoadMoreCard` for a cursor | there are no records |

Choose the shape from what the screen is for:

- **A list** uses all five. Rows with many comparable fields are a `Table`; a title, a line of detail and a state are a `RecordList`, which needs no sideways scroll on a phone. A paged table has no inner scroll of its own.
- **A record** is the header with a back link, tabs (`TabNav`) when it has more than one subject, then `SplitLayout`: the record in the wide column, its next step and surroundings in the narrow one.
- **An application's home** is `WorkspaceHome`: figures, then launch cards. No home lays itself out.
- **Adding or editing a record** opens a `FormDialog` from the header or the card's `actions`, so a list opens on its list. A form with its own list, preview or more than about eight fields is its own page state with a back link and a `SplitLayout`, and its save buttons sit in the header.
- **A step that cannot be taken back** asks through `useConfirm` (or `ConfirmationDialog`), never `window.confirm`.
- **A job of several steps** shows `StepList`; on a phone only the current step keeps its name.

Rules that keep it whole:

- Titles inside cards come from the card (`SectionCard`, `DataCard`), with the count beside the title and the card's own action at the end. Do not hand-write a heading row.
- A card never holds another card. A group inside a card is `crm-inset`, a rule or a gap.
- Loading, failed and empty states belong to the card that will hold the records (`loading`, `error`, `empty`), so the header and the filters stay put.
- A label with its value is `FactsGrid`; a line of a total is `SummaryLine`. A notice is `Alert`.
- `apps/crm-sales` serves `/style`, which draws the kit with no class name in the file. Change it when the kit changes.

## The shell, and the rule that keeps it one shell

- **Regions.** `ShellFrame` writes the outer landmark structure once: a sidebar column and a content
  column with a header, one scrolling `<main id="crm-main">`, and (when enabled) a footer row.
  Workspace screens render content inside that main landmark and must not add another `<main>`;
  use a `<div>` or semantic sectioning elements such as `<section>` for page content. The public
  legal shell also uses `ShellFrame`, with its public navigation and footer.
- **One navigation.** `packages/ui/src/shell/nav.ts` holds the legacy sidebar - three groups in
  legacy order - and every host renders that one table. Each item names its owning
  application and its path; `SERVED` is the single answer to who answers it today, so a route that
  has not migrated still links to the legacy app and no item is ever a dead link. Adding a route to
  `SERVED` is what moves an item; do not fork the table per app.
- **One item per screen.** Nothing appears twice. The legacy host renders the table as callbacks
  (its routes are state); the Next apps render it as links, with cross-app targets resolved through
  `NEXT_PUBLIC_APP_URL_<SLUG>` and the local development ports as the fallback.
- **`aria-current` only where it is true.** An item is marked as the current page only inside the
  application that serves it; everywhere else it is an ordinary link to another application.
- **The `(app)` boundary.** `(app)` adds the authenticated workspace shell. Sign-in and bootstrap
  routes stay outside it. Public legal pages also stay outside `(app)`, but use `LegalShell` /
  `PublicShell` with their own public chrome; they are not bare pages.
- **A screen never paints a `<header>`, `<nav>` or `<footer>` of its own.** The frame owns them, and
  a second one is a second product. The header's controls are the shell's too: `AppShell` renders the
  search trigger and its palette, the theme switch, the reminders bell, the quick add, the signed-in
  identity, the language switch and sign out, in the legacy order. A host supplies only what it alone
  knows - `owner`, `onSignOut`, `palette.extraItems`, `notifications`, `quickAdd` - and a control whose
  data it does not have is not rendered, never rendered empty. `headerSearch`, `headerActions` and
  `sidebarActions` remain as escape hatches for a control that is genuinely one application's; a host
  that fills them is forking the header, and `tests/shell-header-parity.test.ts` fails it.
- **Sign-in renders outside the shell.** `/login` and `/sign-in` sit outside the `(app)` group, and a
  shell host steps aside when nobody is signed in, so the form is never framed by a header, a sidebar
  or a footer. `packages/ui/src/auth/AuthShell.tsx` is that screen's layout - the brand lockup, the
  card, the product line, centred - and `@aqar/auth`'s `LoginScreen` renders inside it. The five
  regions it marks with `data-a11y-auth` (`card`, `form`, `field`, `submit`, `footer`) are measured
  against the spacing scale on the signed-out route; all five are required.
- Per-app differences belong to the information architecture, not the visual language: two apps may
  show different information; they may not look like two products.

## The guards, and what to do when one fails

Two guards, and both are part of the deliverable rather than an obstacle to it.

**`scripts/check-style-layer.mjs`** - run it with `pnpm check:style`; it also runs inside
`pnpm build` and in CI. Its source-file inventory includes `src/`, `packages/ui/src`, and app route/feature trees. Rule
coverage is narrower than that inventory: in particular, `raw-grid` is gated only to
`src/features/`, while numeric `leading-*` checks apply to feature files and shared UI files
under `src/` or `packages/ui/src`. Do not infer that every rule covers every app directory.
It fails on:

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
3. Compose the page from the regions in "The page anatomy", in that order. Write a class name only
   for what the regions do not cover: `crm-grid-*` for columns, `crm-row` and `crm-stack` for a line
   or a column of controls. Every value you need should already have a name in `tokens.css`.
4. If a component or a value is missing, add it to `packages/ui` or to `tokens.css` first, with its
   states and its RTL behaviour, then use it. A component that exists only inside one screen is a
   screen detail, not a system component.
5. Design the states the screen actually produces: a loading skeleton at final dimensions, an empty
   state that names the next action, an error that says what failed, a disabled control that
   explains why, and visible focus.
6. Run `pnpm check:style` and the audit; when a browser is available, inspect desktop and phone,
   RTL and LTR, keyboard focus, contrast and reduced motion. Claim only the checks you ran.

## Pre-delivery UX & B2B checklist

Run this checklist before shipping any screen, form, table or shared primitive (adapted to this repository's token and primitive layer — no CDN fonts, no GSAP, no decorative presets):

- **Contrast on real pairs:** Verify WCAG AA (`4.5:1` normal text, `3:1` large text/UI) on both themes. In light mode, filled primary buttons use `--primary: var(--accent-text)` (never raw `--accent`, which measures `3.27:1` against `--primary-foreground`). Use `-text` variants (`--accent-text`, `--error-text`, etc.) for text, never fill tokens.
- **Enterprise B2B density & restraint:** Keep one primary action per header/surface, avoid nested card containers, use tabular numerals (`tabular-nums`) for amounts/dates/IDs, and skip decorative gradients, blur/glassmorphism or hover-only actions.
- **Complete states & motion:** Ship final-dimension skeletons (not bare spinners), actionable empty states, descriptive error states with retry, disabled explanations, visible focus rings, and `motion` v15 respecting `prefers-reduced-motion`.
- **Both directions & widths:** Check Arabic RTL first, then English LTR, across desktop and narrow phone widths (`320px`+ with zero horizontal overflow).

## Anti-patterns

- A styling literal in a screen, which the style-layer guard will fail.
- A second button, table or dialog that duplicates one in `src/components/ui`.
- A spinner where a skeleton belongs.
- An empty state that says "no data".
- One big card that wraps the header, the filters, the table and the pagination.
- A create form that sits open above or below the list it adds to.
- `window.confirm`, `alert` or `prompt`.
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
- The regions stand in the anatomy's order, and any difference is a reason the report can name.
- All states are designed: loading, empty, error, success, validation, disabled, focus, narrow.
- Both directions were checked, Arabic first, and the report says what was inspected.
- No invented data, no decorative default, no second copy of an existing component.
- Accessibility behaviour is preserved or handed to `web-design-guidelines` for review.

## Related skills

`arabic-ux-content` for the copy and direction rules, `web-design-guidelines` for the accessibility review, `frontend-product-flow-architect` for the journey, `react-best-practices` for the implementation, `performance-and-seo` for what the page costs.
