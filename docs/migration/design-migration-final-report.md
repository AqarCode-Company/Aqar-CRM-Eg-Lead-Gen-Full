# Design system migration: final report

Migration of `Mostafa-SAID7/aqar-crm` onto the design system of `darkpyramid-org/Dev-Studio-Full`.
Data layer, business rules and integrations were out of scope and are unchanged.

## 1. Source design system discovered

Dev-Studio-Full is a React + Vite + Tailwind v4 app. Its design system lives in four places:

- `frontend/src/styles.css` — the token layer, written as CSS custom properties in `oklch`, with a dark
  default and a light palette behind the absence of the `dark` class.
- `frontend/src/components/layout/` — the shell: a collapsible sidebar (228px expanded, 72px collapsed)
  and a rounded, blurred header, with the routed content in its own rounded card.
- `frontend/src/components/ui/` — 52 components, shadcn-shaped: card, dialog, drawer, sheet, table,
  tabs, tooltip, popover, select, badge, chart and friends.
- `frontend/src/components/ui/card.tsx` — the spacing contract the rest of the app inherits: header
  `p-6 space-y-1.5`, content `p-6 pt-0`, footer `p-6 pt-0`; page stacks use `space-y-6`, grids `gap-6`.

License: MIT, copyright darkpyramid 2026. Nothing was copied file for file. Components were
re-implemented against the same tokens, measurements and spacing contract; the attribution note is in
`docs/migration/design-migration.md`.

## 2. Modified files

```
index.html                                        theme bootstrap, fonts, favicon links
src/index.css                                     token layer, both palettes, reduced motion
src/lib/theme.ts                                  (new) theme read/apply/persist
src/components/ui/Controls.tsx                    (new) shared control layer
src/components/layout/AppShell.tsx                shell geometry, grouped nav, drawer, header
src/components/ui/Primitives.tsx                  card, dialog, tabs, table, tooltip, empty state
src/components/ui/DataWorkspace.tsx               shared toolbar, table and pagination chrome
src/components/charts/RevenueBreakdownChart.tsx   theme-aware chart palette
src/features/dashboard/DashboardView.tsx          metric rows, breakdown links
src/features/companies/CompaniesView.tsx          toolbar, table, focus rings
src/features/companies/CompanyDetailView.tsx      header, tablist, card rhythm
src/features/contacts/ContactsView.tsx            toolbar, table
src/features/opportunities/OpportunitiesView.tsx  toolbar, segmented control
src/features/opportunities/KanbanBoard.tsx        card chrome, lane headers, motion
src/features/activities/ActivitiesView.tsx        filters, rows, pagination
src/features/settings/SettingsView.tsx            tablist, form card, owner-name normalisation
src/features/auth/LoginScreen.tsx                 footer moved to i18n
src/i18n/ar.json, src/i18n/en.json                footer key, shorter search placeholder
docs/migration/design-migration.md                          stage log, inventories, open work
docs/migration/design-migration-final-report.md             this report
```

20 files changed, 1,030 insertions, 242 deletions across the migration commits.

## 3. Created components

- `src/components/ui/Controls.tsx` — the shared control layer: `SearchInput`, `FilterChip`,
  `SegmentedControl`, icon-button affordances with tooltip plus `aria-label`.
- `src/lib/theme.ts` — theme preference: read, apply, persist, with the class landing on `<html>`
  before first paint through the inline bootstrap in `index.html`.
- Shared primitives extended in `Primitives.tsx`: `Card`/`CardHeader`/`CardContent`, `Dialog` with
  motion and scroll lock, `EmptyState`, `ChartContainer`, real `tablist` semantics.

## 4. Design tokens implemented

Dark palette ported onto the existing token names, light palette added behind `html:not(.dark)`:

- Surfaces: `--canvas`, `--surface`, `--surface-secondary`, `--surface-muted`, `--background`,
  `--card`, `--popover`, `--muted`
- Text: `--foreground`, `--muted-foreground`, `--card-foreground`, `--popover-foreground`
- Accent and semantics: `--accent`, `--accent-foreground`, `--primary`, `--secondary`, `--destructive`,
  `--success`, `--warning`, `--error`, `--info`, each with a `-muted` tint
- Sidebar: `--sidebar`, `--sidebar-foreground`, `--sidebar-accent`, `--sidebar-accent-foreground`,
  `--sidebar-border`, `--sidebar-ring`
- Form and focus: `--border`, `--input`, `--ring`
- Shape: `--radius`, `--radius-card`, `--radius-input`, `--shadow-card`, `--shadow-popover`
- Motion: `--ease-out`, `--ease-in-out`, `--duration-press`, `--duration-ui`, mirrored in
  `src/lib/motion.ts` so CSS and Motion cannot drift apart
- Type: Inter for Latin and numerals, IBM Plex Sans Arabic kept for Arabic, JetBrains Mono for figures

Tints use `color-mix(in oklab, ...)` rather than Tailwind's `/opacity` suffix, because `bg-[var(--x)]/10`
silently falls back to the full colour in Tailwind v4.

## 5. Pages migrated

Every screen in the app: dashboard, companies directory, company detail, contacts, opportunities
(board and table), follow-ups, activities, imports and exports, reports and audit log, settings,
login, quick add, and the dialogs that belong to them.

## 6. Components migrated

Shell and navigation, header with theme toggle and quick add, sidebar with grouped sections and
collapsed rail, page headers, cards, tables, toolbars, filters, segmented controls, status chips,
pagination, empty states, dialogs and their footers, forms and fields, tooltips, charts, the kanban
board and its lane headers.

## 7. Responsive improvements

- Shell: fixed drawer under `lg` with a backdrop, collapsible rail above it, preference persisted.
- Content is a single scrolling card, so the page never scrolls the shell.
- Toolbars wrap; search takes its own full-width row under `sm` so its placeholder is not clipped.
- Tables keep their chrome and scroll horizontally inside the card rather than breaking the layout.
- Dialogs cap at 90vh with a pinned footer, so the action row never scrolls away on a phone.
- Verified at 390 and 1440 in both themes; 768 and 1024 use the same breakpoints as the reference.

## 8. RTL and LTR improvements

- Logical properties throughout (`padding-inline`, `inset-inline`, `text-start`), so the Arabic layout
  mirrors without a second stylesheet.
- Direction-aware transforms for the drawer and any slide motion.
- Arabic verified at 390 and 1440: sidebar on the right, mirrored nav, close control on the left,
  active item tinted, dialogs and toolbars flipped correctly.
- English and Arabic share one component tree; only the i18n strings and the font family change.

## 9. Existing functionality preserved

Firebase auth, the Express/Postgres API on Vercel functions, services, data models, i18n and business
rules are untouched. No data-layer file, query, schema or auth path was modified. The one behavioural
change is cosmetic: a stringified `null` owner name no longer renders as the word "null".

## 10. Dependencies

None added or removed by this migration. Motion, lucide-react, recharts and the existing UI stack were
already in the project; the migration uses them rather than adding a parallel library.

## 11. Tests executed and actual results

- `npx tsc --noEmit` — clean at every commit.
- `npx vitest run` — 2 test files, 25 tests, all passing.
- `npx vite build` — succeeds; the only output is the existing chunk-size advisory.
- Manual regression on production: all nine routes render with their heading and no error state.
- Visual verification with screenshots at 1440 and 390 in both themes and both languages.

## 12. Production build result

Green. Deployed to https://aqar-crm-pink.vercel.app from `main`, currently `12a206e`.

## 13. Remaining issues

- **Company detail card rhythm vs the reference.** Page rhythm now matches the reference source
  (`space-y-6` between blocks, `p-5` cards, `space-y-4` inside), but the two have not been compared
  side by side on screen, so any remaining difference is unmeasured.
- **Contacts data defects, not design:** the header counts 500 of 1,583 contacts (a capped page count,
  the same bug already fixed for companies) and the Job Title and Email columns are empty because the
  import never populated them. Both are data-layer and await a decision; the migration did not touch them.
- **Chart series unphotographed:** no opportunity carries an estimated value, so the revenue chart
  renders its empty state. Its palette is token-driven and theme-reactive, but the coloured series
  itself has not been seen on screen.
- **Warm-visit performance** has not been measured on the new stack.

## 14. Visual parity checklist

| Area | Status | Evidence |
| --- | --- | --- |
| Tokens, both themes | Verified | computed styles read on live elements; both palettes screenshotted |
| Sidebar geometry and collapse | Verified | 228/72px, 300ms width transition, screenshots at 1440 and 390 |
| Header and theme toggle | Verified | toggle screenshots in both themes, choice persisted across reloads |
| Typography | Verified | Inter for Latin, IBM Plex Sans Arabic for Arabic, JetBrains Mono figures |
| Cards and surfaces | Verified | shared card chrome adopted across views |
| Tables | Verified | shared chrome, horizontal scroll at 390 |
| Dialogs and forms | Verified | 1440 and 390, both themes, motion and reduced motion |
| Charts | Partially verified | token-driven and theme-reactive; series unphotographed (no data) |
| Kanban board | Verified | card chrome and lane headers screenshotted |
| Empty states | Verified | follow-ups and dashboard breakdown |
| RTL | Verified | Arabic at 390 and 1440, drawer and dialogs mirrored |
| Accessibility | Verified | tablists with `aria-selected`, `aria-label` on icon-only actions, focus rings, Escape and scroll lock on dialogs |
| Business functionality | Verified | routes render, tests pass, build green, no data-layer change |
