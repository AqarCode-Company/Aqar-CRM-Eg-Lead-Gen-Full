# The app shell: what the legacy app had, and where it lives now

- **Purpose:** the inventory behind the shared shell, written before the change that acted on it. It exists so the next person can see what was missing and why, instead of discovering it one screen at a time.
- **Baseline:** `main` at `72ba10c`.
- **Status:** the shell is promoted to `packages/ui/src/shell`, rendered by all seven applications and by the legacy app, with one shared navigation (see the last section).

## The inventory

| Piece | Legacy home | Which of the seven apps had it | Where it lived |
|---|---|---|---|
| Shell frame: a sidebar column and a content column of three rows - the header, the one scrolling region, the footer | `packages/ui/src/legal/ShellFrame.tsx`, shimmed at `src/components/layout/ShellFrame.tsx` | 1 of 7 - `crm-sales`, only on its four legal routes | `packages/ui`, filed under `legal/` and exported only as `@aqar/ui/legal/shell-frame` |
| Brand lockup (`ShellBrand`: tile, name, tagline) | same file | 1 of 7 (the same four routes) | same |
| Footer row (`ShellFooter`: product name and the three public pages) | same file | 1 of 7 (the same four routes) | same |
| Public shell (legal navigation, header title and action, mobile drawer, focus trap) | `packages/ui/src/legal/PublicShell.tsx`, through `LegalShell` | 1 of 7 (`crm-sales` legal routes) | `packages/ui/src/legal` |
| Signed-in app shell: header (drawer toggle, sidebar collapse, search trigger, breadcrumb, notifications panel, theme, quick add), sidebar navigation, sidebar footer (owner, language, sign out), mobile drawer | `src/components/layout/AppShell.tsx` | 0 of 7 | legacy `src/` only |
| Navigation data: 19 routes in three labelled groups | inline in `src/components/layout/AppShell.tsx` | 0 of 7; `market-research` had a seven-item strip of its own | legacy `src/` only |
| Command palette (Cmd-K) | `src/components/layout/CommandPalette.tsx` | 0 of 7 | legacy `src/` |
| Content column wrapper (`main#crm-main`, route padding) | `packages/ui/src/legal/ShellFrame.tsx` | 1 of 7, as a copy: `apps/market-research/app/competitors/layout.tsx` wrapped every page in its own `<main>` | one shared, one per-app copy |
| Language switch and sign out | the legacy sidebar footer | 1 of 7, as a copy inside `apps/venture-studio/app/venture-studio-home.tsx` | copies |
| Page header kit (`PageHeader`, `PageHeaderActions`, `PageHeaderBadge`, `TabNav`) | `src/components/ui/*` transitional shims | 2 of 7 (`market-research`, `venture-studio`) | `packages/ui`, promoted |
| Shell CSS (`.crm-shell`, `.crm-shell-sidebar`, `-header`, `-footer`, `-nav`, `-brand`) | `packages/ui/src/styles/primitives.css` | 7 of 7 - every app's `globals.css` imports it | `packages/ui` |

## What the inventory says

The frame, the brand, the footer and the public shell had been promoted, but they were filed under `legal/` and wired only into the legal pages. The signed-in shell - the header with its controls, the sidebar navigation, the identity footer - had never been promoted at all, so no application had chrome for its own screens, and the two applications that did have navigation or account controls had each written their own.

The CSS for the whole shell was already shared by all seven. What was missing was the component and the wiring, not the design.

## What the shell is now

`packages/ui/src/shell`:

- `ShellFrame.tsx` - the frame, `ShellFooter` and `ShellBrand`. `@aqar/ui/legal/shell-frame` still resolves, as a re-export, so the public pages and the product share one frame.
- `AppShell.tsx` - the signed-in shell. What differs between applications is a parameter: `brand`, `navGroups`, `activeHref`, `title`, `owner`, `headerSearch`, `headerActions`, `sidebarActions`, `linkComponent`, `collapseKey`, `labels`.
- `shellLabels(t)` - the seven shell strings, mapped once.
- `ShellLocaleSwitch.tsx` - the language control.

Each application renders it from its own layout through an `app/shell.tsx` that is only that application's route table plus `usePathname`. `crm-sales` renders it through a `(workspace)` route group, because its legal pages bring the public shell and two nested sidebars are worse than none.

## Two rules that keep it one shell

- **An application's navigation lists the routes that application serves today**, not the legacy app's 19. A nav item that 404s is worse than a short nav; when a route moves, it is added to that application's table.
- **A difference is a parameter, not a fork.** If an application needs a header control, it passes it through `headerSearch`, `headerActions` or `sidebarActions`. A second copy of the shell in an app is the failure this inventory was written to prevent.

## One navigation, rendered by eight hosts

The shell is only "the same shell" if the sidebar is the same sidebar. So the navigation is not a
per-app table: `packages/ui/src/shell/nav.ts` holds the legacy app's three groups, their items and
their order, and every host renders that one table.

Each item names two things:

- `owner` - the application that owns the screen, from
  [the feature inventory](../architecture/migration/feature-inventory.md). The dashboard, prospects,
  companies, contacts, opportunities, follow-ups and activities belong to CRM & Sales; competitors to
  Market Research; ideas to Venture Studio; websites to Commercial Hub; assistant, campaigns, jobs,
  social, channels, matching, imports, reports and settings to Growth & Operations; the style
  reference to the design system, which is not an application.
- `path` - the URL the screen is served at. The migration keeps URLs, so the same string is both the
  legacy app's path and the owning application's path once the route moves.

`SERVED` in the same file is the single answer to "who answers this today": a route listed under its
owner is linked there, and every other item is linked to the legacy app, which still answers all of
them. That is what keeps the navigation from producing dead links while the routes are still moving,
and it is one line to change when a route lands. Two consequences, both deliberate:

- An item is marked as the current page only inside the application that serves it. In every other
  application the same item is an ordinary link to another application, so the sidebar never
  misreports where the reader is.
- Nothing appears twice. The legacy app renders the table as callbacks (its routes are state), the
  seven applications render it as links, and the groups, items and order are identical in both.

The base URL of each application comes from `NEXT_PUBLIC_APP_URL_<SLUG>` (see
`apps/market-research/.env.example`), falling back to the local development ports in
`packages/ui/src/shell/apps.ts` so two applications running side by side link to each other without
configuration.
