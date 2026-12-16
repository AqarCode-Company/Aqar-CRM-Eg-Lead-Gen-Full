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
- Next: Stage 4 (shell), then the remaining Stage 5 conversions, then the pages.
