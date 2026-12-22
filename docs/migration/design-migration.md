# Design system migration: Dev-Studio-Full → AqarCode CRM

Working document for the visual migration. Source: https://github.com/darkpyramid-org/Dev-Studio-Full
(MIT, copyright darkpyramid 2026). Patterns are re-implemented here against the source's tokens and
measurements; no source files are copied. Data layer, auth, services and i18n are untouched by design.

## Stage 1 — Source design inventory

### Tokens (from `frontend/src/styles.css`, Tailwind v4 `@theme inline`)

| Token | Light | Dark (what we ship today) |
| --- | --- | --- |
| background | `oklch(0.978 0.016 88)` | `oklch(0.155 0.008 80)` |
| foreground | `oklch(0.18 0.02 82)` | `oklch(0.965 0.008 85)` |
| card | `oklch(0.995 0.007 88)` | `oklch(0.185 0.01 80)` |
| popover | `oklch(0.996 0.006 88)` | `oklch(0.175 0.01 80)` |
| primary (emerald) | `oklch(0.62 0.165 155)` | `oklch(0.75 0.15 155)` |
| primary-foreground | `oklch(0.995 0.005 88)` | `oklch(0.14 0.01 155)` |
| secondary | `oklch(0.94 0.022 86)` | `oklch(0.235 0.01 80)` |
| muted | `oklch(0.945 0.018 88)` | `oklch(0.215 0.01 80)` |
| muted-foreground | `oklch(0.48 0.024 82)` | `oklch(0.65 0.015 82)` |
| accent (surface tint) | `oklch(0.935 0.026 86)` | `oklch(0.22 0.012 80)` |
| destructive | `oklch(0.58 0.22 25)` | `oklch(0.65 0.22 25)` |
| border | `oklch(0.895 0.02 86)` | `oklch(0.255 0.01 80)` |
| input | `oklch(0.915 0.018 86)` | `oklch(0.235 0.01 80)` |
| ring | primary | primary |
| sidebar | `oklch(0.965 0.018 88)` | `oklch(0.135 0.008 80)` |
| sidebar-accent | `oklch(0.925 0.026 86)` | `oklch(0.21 0.01 80)` |
| sidebar-border | `oklch(0.89 0.02 86)` | `oklch(0.225 0.01 80)` |

Charts: `--chart-1..5`, emerald → amber → terracotta → blue → sand.

### Radius, shadow, typography, motion

- Radius: base `0.5rem`; sm = −4px, md = −2px, lg = base, xl = +4px, 2xl = +8px, 3xl = +12px, 4xl = +16px.
- Shadows: `shadow-sm` on shell surfaces, `shadow-2xl` on the mobile drawer, popovers on the popover token.
- Typography: `Inter` for sans, `JetBrains Mono` for figures and code. Font features `cv02/cv03/cv04/cv11/ss01/ss03`. Body antialiased.
- Breakpoints: Tailwind defaults, with `md` as the shell's desktop switch (drawer → fixed sidebar).
- Motion: transitions are CSS, 150–300 ms; the sidebar animates `width, transform` over 300 ms ease-in-out; Radix drives overlay enter/exit.
- Scrollbars: 6px, thumb = border colour, track transparent, no arrow buttons.

### Layout components (line counts from `src/components/layout/`)

| File | Lines | What it owns |
| --- | --- | --- |
| `app-shell.tsx` | 100 | `h-dvh` flex root on `bg-muted/30`; sidebar + main column with `p-2 gap-2`; `<main>` is a `rounded-2xl` card with `border-border/60 shadow-sm`; owns palette, mobile drawer, collapse preference in `localStorage`; ⌘K opens the palette |
| `app-sidebar.tsx` | 217 | 228 px expanded / 72 px collapsed (`md:w-[228px]`, `md:w-[72px]`), `p-2`, `transition-[width,transform] duration-300`; brand row; grouped nav with uppercase section labels; active item = `bg-primary/10 text-primary ring-1 ring-primary/20`; collapsed items are `size-9` with a right-side tooltip; mobile is a fixed drawer with a blurred backdrop |
| `app-header.tsx` | 121 | `rounded-2xl bg-background/80 backdrop-blur-sm border-border/60 shadow-sm px-3 py-2`; mobile menu + collapse toggles (`size-8 rounded-xl`), centre search trigger with a ⌘K kbd chip, presence, theme toggle, language toggle, notifications |
| `inner-sidebar.tsx` | 222 | Section column with a header: `size-7 rounded-xl bg-primary/10` icon chip, 10 px uppercase `tracking-[0.15em]` label with count, `size-6` add button; search field; list rows |
| `page-container.tsx` | 20 | `p-2 sm:p-3 gap-2 sm:gap-3`, `flex-1 overflow-hidden` |
| `page-header.tsx` | 44 | Title/subtitle block with an actions slot |
| `page-section.tsx` | 20 | Card-section wrapper |
| `tab-nav.tsx` | 82 | Underline tab row |
| `split-layout.tsx` | 87 | Two-pane list/detail split |
| `command-palette.tsx` | 111 | ⌘K palette |
| `notification-center.tsx` | 161 | Bell + popover list |
| `presence-indicator.tsx` | 137 | Avatar presence dots |

### Component library (`src/components/ui/`, 52 files)

shadcn-style set: accordion, alert, alert-dialog, aspect-ratio, avatar, badge, breadcrumb, button,
calendar, card, carousel, chart, checkbox, collapsible, command, confirm-dialog, context-menu, dialog,
drawer, dropdown-menu, empty-state, form, hover-card, input, input-otp, label, list-pagination, menubar,
navigation-menu, pagination, password-input, popover, progress, radio-group, resizable, scroll-area,
select, separator, sheet, sidebar, skeleton, slider, sonner (toasts), switch, table, tabs, textarea,
toggle, tooltip, plus tests.

## Stage 2 — Target page inventory (AqarCode CRM)

### Routes (from `NAV_ITEMS` in `src/components/layout/AppShell.tsx`)

`dashboard`, `companies`, `contacts`, `opportunities`, `follow-ups`, `activities`, `imports`, `reports`, `settings`.
Plus the unauthenticated `LoginScreen` and the company detail view reached from `companies`.

### Screens and their sizes

| File | Lines | Notes |
| --- | --- | --- |
| `features/companies/CompaniesView.tsx` | 1435 | Directory: filters, table, pagination, bulk selection |
| `features/companies/CompanyDetailView.tsx` | 1216 | Detail: info cards, activities, opportunities |
| `features/imports/ImportsView.tsx` | 905 | Upload, mapping, results |
| `features/settings/SettingsView.tsx` | 788 | Workspace, preferences, reference data |
| `features/opportunities/OpportunitiesView.tsx` | 599 | Board/table switch, filters, grouping |
| `features/contacts/ContactsView.tsx` | 581 | Contact cards |
| `features/opportunities/KanbanBoard.tsx` | 566 | Lanes, cards, stage moves |
| `features/activities/ActivitiesView.tsx` | 505 | Timeline and filters |
| `features/companies/CompanyFormDialog.tsx` | 504 | Create/edit company |
| `features/companies/EmailComposerDialog.tsx` | 470 | Send email |
| `features/dashboard/DashboardView.tsx` | 391 | KPIs, charts, empty states |
| `features/quick-add/QuickAddDialog.tsx` | 318 | Quick add |
| `features/opportunities/OpportunitiesTable.tsx` | 284 | Table presentation |
| `features/reports/ReportsView.tsx` | 131 | Report tables and charts |
| `features/auth/LoginScreen.tsx` | 68 | Sign-in |

### Shared pieces already in the repo

`components/ui/Primitives.tsx` (1626 lines: Button, Card, Input, Textarea, Select, DatePicker,
SearchInput, Checkbox, Switch, DropdownMenu, Progress, Separator, SegmentedControl, StatusText, Dialog,
ConfirmationDialog, EmptyState, LoadingState, ErrorState), `components/ui/DataWorkspace.tsx` (267:
sortable headers, filter chips, pagination), `components/ui/Tooltip.tsx` (160), `components/ui/Controls.tsx`
(new shared layer: IconButton, Badge, StatusPill, Tabs, Pagination, FilterChip, Table primitives, Skeleton),
`components/feedback/ToastContext.tsx`, `components/charts/*` (Recharts).

## Stage log

- **Stage 3 (tokens) — landed.** Dark palette ported onto the existing token names in `src/index.css`, light
  palette added behind `html:not(.dark)`, sidebar tokens introduced, radii and shadows re-derived.
- **Stage 5 (partial) — landed.** `Controls.tsx` added and adopted in the shell, the data workspace and the
  opportunity sort control; icon-only actions now carry a tooltip plus `aria-label`.
- **Stage 4 (shell) — landed** (2d7f568). Root is `h-dvh` with the sidebar and main column as siblings
  (`gap-2 p-2`); sidebar 228px/72px with a 300ms width transition, fixed drawer under `lg`, collapsed items
  named by tooltip, preference in `localStorage`; grouped nav with uppercase section labels; header is the
  rounded blurred bar; the content area is its own `rounded-2xl` card that scrolls internally. RTL uses
  logical properties and direction-aware transforms.
- **Stage 4b (themes) — landed** (bd5f9b2, 145e216). Sun/Moon toggle in the header with a pre-paint
  bootstrap in `index.html`, choice persisted, both palettes verified on the dashboard and the companies
  directory. The body surface moved off the hardcoded `#0e0c08` onto tokens; that was a real mixed-surface
  bug in light mode.
- **Stage 6 started** (285597e). Dashboard breakdown rows and detail links take the shared hover tint and
  focus ring.
- **Stage 5 adoption — landed** (856b2fb, 069ef22, 1f754af, 2ceade9). Companies and company detail were the
  first two pages through: the last raw buttons carry the shared control styling and focus ring, the detail
  tab row is a real tablist with `aria-selected`, and the opportunity board moved its cards and lane headers
  onto the shared card chrome. Inter for Latin and numerals, IBM Plex Sans Arabic kept for Arabic.
- **Stage 6, second pass** (b1d61d4, 4f3eb6f, 0200abf). Activities, follow-ups, reports and settings needed no
  structural work: their filters, tables and empty states were already on the shared tokens and chrome.
  Three real defects fixed instead:
  - the revenue chart carried dark-only hex values for grid, axis, tooltip and series, so light mode would
    have drawn a dark tooltip on a light card. It now reads the theme tokens and re-reads them when the
    header toggle flips. The chart renders its empty state today because no opportunity has an estimated
    value, so the recoloured series is unphotographed.
  - settings rendered the literal word `null` in the owner-name field, from a stringified null coming back
    for an owner name that was never set. The field normalises that to empty.
  - the settings tab strip is a real tablist, matching company detail.
- **Responsive and RTL evidence gathered** at 390 in both languages: mobile drawer (Arabic, mirrored),
  quick-add dialog (Arabic), activities and reports at 390 in English, the company form dialog at 390 in both
  themes, and the imports workspace at 390 in dark.
- **Note on the import flow:** it is not a dialog. The imports workspace is an inline page of step cards
  (upload, Google Sheets link, paste a table, dedupe check, run and report), so it needs no modal treatment
  and the stage 7 dialog sweep does not apply to it.

### Open work, in order

1. Stage 5 adoption: the 44 raw buttons across the views, the 5 ad-hoc tables, the status chips.
2. Stage 6 page by page, each with screenshots in both themes at 1440 and 390. Done: companies, company
   detail, contacts, opportunities (board + table), activities, follow-ups, imports, reports, settings,
   quick add. Remaining: the login screen, which needs a signed-out browser because the lease holds the
   signed-in session.
3. Stage 7 dialogs and forms; Stage 8 responsive and RTL sweep at 390/768/1024/1440 in both languages.
4. Stage 9 motion, Stage 10 side-by-side QA against the reference, Stage 11 regression, Stage 12 cleanup
   and the final report the brief requires.

### Verification notes

- The active nav item measures `oklab(... / 0.12)` with a 1px 30% ring on the live element, confirmed by
  reading computed styles; it reads bolder in a downscaled screenshot than the value suggests, so Stage 10
  compares it against the reference render rather than against a screenshot of our own.
- The cloud browser cannot complete Google's popup sign-in on a Firebase Hosting channel origin, so
  branch previews are screenshot-able only as the login screen. Production carries the signed-in session.
