# The app shell: what the legacy app had, and where it lives now

- **Purpose:** the inventory behind the shared shell, written before the change that acted on it. It exists so the next person can see what was missing and why, instead of discovering it one screen at a time.
- **Baseline:** `main` at `72ba10c`.
- **Status:** the shell is promoted to `packages/ui/src/shell` and rendered by all seven applications and by the legacy app.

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
