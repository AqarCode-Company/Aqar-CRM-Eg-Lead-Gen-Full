# Open defects

The canonical list. One entry per defect: the symptom in the user's words, the root cause,
the defects it shares a cause with, the commit that fixed it, and how it was verified.
Updated in the same commit as the fix.

Status values: **fixed**, **open**, **needs his call**.

## Fixed

### 1. "The sidebar and the tab navigation are not actually applied"
- Root cause: both were rebuilt from the reference's look instead of its source. The tabs
  were a hand-rolled underline strip, not the reference's tray-and-pill primitive.
- Related: #11 (centralize design-system patterns) on GitHub.
- Fix: `8c0b9df` (sidebar and TabNav rebuilt from `components/layout` and `components/ui/tabs`).
- Verified: production screenshots of the expanded sidebar, the collapsed rail, the company
  detail tab tray and the settings tabs. Live demo is behind sign-in, so parity is
  source-level, not photographic.

### 2. "It is still using the default" — native tooltips
- Root cause: `title` attributes fell through to the DOM, so the browser drew its own grey
  tooltip; the collapsed rail had a real tooltip and everything else did not.
- Related: same class as the platform-control defects below.
- Fix: `478c33c`, `caaaa9c`, `711e099` (native titles replaced; `Button` routes `title`
  through `Tooltip`), then `d885b8c` (tooltip only where the label is not already on screen).
- Verified: hovered the header collapse control, a sortable column head and a kanban card on
  production; asserted the bubble text and its absence.

### 3. Edit form opens without the record's data, and saving could erase it
- Symptom: "in some cases, when he opens something to edit, the existing data is not there."
- Root cause: the company form seeded governorate/city/area from `inferLocationHierarchy`
  instead of the record's stored ids, so a region label the keyword tables did not recognise
  opened three empty fields and saving wrote null over real data. The seeding effect also
  depended on the `refs` object, so any re-render reset the form mid-edit, and the city list
  filtered by parent governorate, so a stored city could render as an empty select.
- Related: #5 (client-side company loading) only in that both are about what the client holds.
- Fix: `ec46b1f` (seed from the record, key the effect on the record id, keep the selected
  city in its own list) and `c929637` (save writes a diff, never the whole record).
- Verified: `src/lib/companyUpdateDiff.test.ts`, five cases — untouched location ids never
  appear in the update, an explicit clear does, an untouched save writes nothing, derived
  search text only when a source field changed, timestamps compared by value. All pass.

### 4. "The screen shakes when a component opens"
- Root cause: the dialog's scroll lock hid the body scrollbar and then padded the body by the
  scrollbar width to compensate; that padding moved the layout itself.
- Related: none.
- Fix: `d64ee23` (reserve the gutter once with `scrollbar-gutter: stable`, delete the padding).
- Verified: layout-shift observer on production with a forced 10px classic scrollbar —
  0.0076 before, 0 after. Overlay-scrollbar viewports measured 0 in both cases.

### 5. "Filter and sort hang for seconds"
- Root cause: `filterCompaniesList` called `resolveCompanyLocation` for all 1,755 companies on
  every keystroke, and `sortCompaniesList` called it again inside the comparator. That function
  runs keyword matching plus linear scans over countries and regions and builds strings.
- Related: #5 and #6 on GitHub (client-side loads) — same family, different fix.
- Fix: `b09377b` (labels and search haystacks cached per company, keyed on the object plus a
  signature of the location fields).
- Verified: typing into the companies search costs 12-18ms per keystroke with no long task
  during typing; one 587ms long task is the first list render, not typing.

### 6. A link to a screen showed the dashboard
- Root cause: navigation was state-only; the URL was never read and never written.
- Related: #10 (global header and CRM-wide navigation).
- Fix: `64599ca` and `579bd92` (path read on mount, mapped to view and company id, pushed on
  navigation, honoured by back and forward; a company id that does not exist lands on the list).
- Verified: production `/companies` and `/opportunities` open their screens.

### 7. Native spinner arrows on a number input (his screenshot, the "14")
- Root cause: `Input` passed `type="number"` through to a native input; the platform draws the
  spinners and changes the value on a scroll wheel pass. The 14 is the companies filter
  "لا تواصل منذ … أيام", not a page size.
- Related: the whole platform-control class below.
- Fix: `0ccde2d` (spinners hidden, wheel blurs instead of editing, once in the primitive).
- Verified: `npx vite build` and the guard test; the four `type=number` uses all go through
  `Input`.

### 19. The Select's type-ahead missed Arabic typed the way people type it
- Symptom: typing a name into a searchable select with a bare alef, without hamza, or with
  tatweel showed "no matching options" even though the list held that name.
- Root cause: the listbox filtered on `label.toLowerCase().includes(query.toLowerCase())`, so
  أ/ا, ة/ه, ى/ي, tatweel and Arabic-Indic digits counted as different characters. Everywhere
  else the app normalises both sides through `normalizeArabicText`.
- Related: #8 below, which counted Arabic type-ahead as part of the hand-written listbox's cost.
- Fix: this commit — `src/lib/selectFilter.ts` compares `normalizeArabicText` on both sides
  (label, value and option group) and `Select` filters through it. Latin stays case-insensitive
  because the normaliser lowercases.
- Verified: `src/lib/selectFilter.test.ts`, 11 cases — hamza-less query, bare alef against a
  stored hamza, tatweel in the query and in the stored label, taa marbuta typed as haa,
  Arabic-Indic digits typed as Latin, Latin case both ways, option-group names, empty query,
  no match; `npx vitest run` 43 tests pass, `npx tsc --noEmit` clean, `npx vite build` green.


### 20. The browser's own validation bubble in an Arabic RTL form
- Symptom: submitting a form with an empty required field showed the platform's
  "Please fill out this field" bubble, in the browser's language, pointing at the control.
- Root cause: no form set `noValidate`, so the browser did its own interactive validation
  before our handler ran.
- Related: #12 below, which recorded it as open.
- Fix: this commit — `components/ui/Form.tsx` renders `<form noValidate>` and, on submit,
  marks every empty required control `aria-invalid`, points it at one `role="alert"` message
  that names the missing fields in the document's language, and moves focus to the first one.
  All 21 forms now go through it; `FormField` carries `data-field-label` so the message can
  name the field, and a required `Select` marks its visible trigger rather than the hidden
  input. The guard test now also fails on a raw `<form>` outside `components/ui`.
- Verified: `npx tsc --noEmit` clean, `npx vitest run` 44 tests pass (the guard test is one of
  them), `npx vite build` green.


### 21. Tooltips: English labels in an Arabic UI, and a bubble cut off at the edge
- Symptom: the sidebar collapse control's tooltip read "Collapse sidebar" over an Arabic
  screen, and a tooltip near the sidebar footer was clipped by the viewport edge.
- Root cause, text: three call sites still carried their own strings instead of a key -
  `SearchInput`'s clear button, the `DatePicker` clear button and the saved-view delete
  control - and the language toggle used an inline Arabic/English pair. A primitive could
  not reach the translation layer at all, which is why the strings were hardcoded there.
- Root cause, geometry: the bubble was placed from the trigger alone with a fixed
  `translate(-50%)` and no viewport clamp, so a label near an edge ran past it, and a
  side-placed tooltip never flipped.
- Related: #2 (native tooltips), which replaced `title` with the primitive but did not
  audit its labels or its collision handling.
- Fix: this commit. `useOptionalI18n` gives a primitive the translation layer without
  throwing outside the provider; every tooltip label now comes from `ar.json`/`en.json`
  (new keys `common.clearSearch`, `common.clearDate`, `app.switchToEnglish`,
  `app.switchToArabic`, `companies.deleteSavedView`). The bubble is measured before it is
  shown and placed by `placeTooltip`, which clamps to an 8px margin, flips top/bottom and
  left/right when the chosen side has no room, and wraps instead of overflowing.
- Verified: `tsc --noEmit` clean, `vitest run` 43 pass, `vite build` green. Label inventory:
  22 `<Tooltip>` call sites; 15 already passed a key, 3 were hardcoded English or an inline
  pair (fixed), 4 are data or prop driven and stay that way - `DataWorkspace` column title,
  `Button`'s `title` pass-through, `IconButton`'s `label` prop, and the contact email.
  Geometry is covered by nine unit cases on the placement function (`tooltipPlacement.test.ts`):
  top and bottom edge flips, both horizontal clamps, both side flips, a trigger at the very
  bottom of the viewport and a bubble taller than the space left. The signed-in screens still
  need a look from the owner; the preview sits behind the CRM's own Google sign-in.

### Repo name and the stored PAT (context for whoever works here next)
- `Mostafa-SAID7/aqar-crm` redirects to `Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full`; the old
  remote URL keeps working, but the API and the Vercel project page use the new name.
- A vault entry labelled "GitHub PAT (Mostafa-SAID7 Midtown-Hostel)" carries write across his
  repos, not just that one. It is what pushes to this repo. The label is misleading; narrow or
  rename it when there is a quiet moment.
- Vercel Hobby allows one shareable preview link at a time: publishing a new one revokes the
  previous.


### 22. Header compared control by control against the reference (defect 17)
- Symptom: the header carried the screen title where the reference puts its search trigger, and
  the reference's search trigger had no equivalent at all.
- Root cause: the header was built from the reference's look, not its source: the control order
  and the palette affordance were never carried over.
- Related: #17 below (the open entry this closes) and #10 on GitHub.
- Fix: this commit. The header now follows `app-header.tsx` control by control: left group with
  the mobile menu and the collapse toggle (`size-8 rounded-xl`, `border-border/60`, hover
  `bg-muted/60` + `text-foreground`), then the search trigger in the middle
  (`rounded-xl`, `bg-muted/40`, `border-border/60`, `max-w-sm`, `Search` at `size-3.5`, a `⌘K`
  chip hidden under `sm`), then the right group with the theme toggle and quick add. The screen
  title left the header because every screen already renders its own `h1`; the reference has no
  title there either. New `CommandPalette` opens from the trigger or ⌘K/Ctrl+K, lists every
  screen plus quick add, filters through `normalizeArabicText`, and takes arrows, Enter and
  Escape. The language toggle stays in the sidebar footer: defect 15's decision is one control,
  in the footer, and the reference's header placement does not override it.
- Verified: `tsc --noEmit` clean, `vitest run` 60 tests pass, `vite build` green. The guard test
  caught the palette's first draft using a raw `<input>`; it now uses the `Input` primitive with
  a new `bare` variant.

### 23. Section headers inside cards were ours, not the reference's (defect 18)
- Symptom: cards carried a hand-written `<h2 className="text-sm font-semibold">`, so the section
  header was a local convention rather than the reference's component.
- Root cause: `CardTitle` and `CardDescription` existed but were never adopted inside the cards;
  the reference's card header is a title at base size with `leading-none tracking-tight` and a
  `text-sm` muted description under it.
- Related: #18 below (the open entry this closes) and #11 on GitHub.
- Fix: this commit. `CardTitle` takes the reference's scale and `CardDescription` the reference's
  `text-sm` muted tone; the 17 hand-written section headings in the dashboard, imports and
  settings cards are now `CardTitle`, so one primitive owns the type and the colour.
- Verified: `tsc --noEmit` clean, `vitest run` 60 tests pass, `vite build` green. The rendered
  comparison on production is pending while Vercel is not deploying (see the note below).

## Needs a screen once Vercel deploys again

Vercel's deployment rate limit for this project was reached at about 07:54 on 17 December, so
main has moved ahead of production. Everything below is merged, type-checked, tested and built,
but has not been seen rendered. Verify in one pass when deployments resume, in this order.

1. Header (b79f859): the search trigger with its ⌘K chip sits between the sidebar toggles and the
   theme toggle; clicking it or pressing ⌘K opens the palette; typing filters it; arrows and Enter
   move; Escape closes; the language toggle is still only in the sidebar footer.
2. Card section headers (e9e8487): dashboard, imports and settings cards show their section titles
   at the reference's base size with the muted description under them, with no clipping at 390.
3. Tooltips (c84e1b4, 2f68ed0): sidebar footer tooltip, header collapse control, a row at the
   bottom of the companies list and a row inside a horizontally scrolled table stay inside the
   viewport; no English label in the Arabic UI.
4. Forms (dfb13bd, 599df1f): submitting an empty required field shows our Arabic message naming the
   fields, red outline and focus on the first, never the browser bubble.
5. Select type-ahead (b8137df): typing a bare-alef, hamza-less, tatweel or taa-marbuta variant
   matches the Arabic option list.

Firebase Hosting is still configured for this repo (`firebase.json`, project
`studio-2123897958-2fe94`), but there is no firebase CLI and no stored credential in the agent
environment, so it cannot be used as a stand-in while Vercel is limited.

### 24. The textarea's resize handle was the platform's (defect 14)
- Root cause: `Textarea` set no resize utility, so the browser drew its own diagonal grip and
  allowed a horizontal drag that broke the column width.
- Related: #13 below, closed in the same commit with evidence rather than a fix.
- Fix: this commit — the primitive allows vertical resize only and caps it at `50vh`; a guard
  test fails if the resize utility or the cap disappears from the primitive.
- Verified: `tsc --noEmit` clean, `vitest run` 61 tests pass (the new guard case is one),
  `vite build` green.

### 13 closed without a fix: no radio or switch is needed
- `Switch` already exists in the primitives (`role="switch"`), `Checkbox` is used in 13 places,
  and nothing in `src` renders a radio input or a radio group. A radio primitive would be dead
  code, so the entry is closed with that evidence rather than by building one.

### 25. Accessibility audit, first slice (GitHub issue 12)
- Scope: the checks a test can hold, taken before the visual ones so nothing regresses while
  Vercel is not deploying.
- Found: 20 `<th>` cells across `DataWorkspace`, `CompaniesView`, `ContactsView`, the settings
  tables and the opportunity table carried no `scope`, so a screen reader announced a cell
  without saying which column it belonged to. No `<img>` was missing `alt`, and every dialog
  already carries `role="dialog"` with `aria-modal`.
- Fix: this commit — `scope="col"` on the `Th` primitive and on all 20 raw header cells; a guard
  test fails on any future `<th>` without `scope` or `<img>` without `alt`.
- Still open for #12: the full keyboard and responsive pass per route, focus order in the
  drawer and dialogs, and contrast measurement in both themes. Those need the screen, so they
  sit in the verification queue.
- Verified: `tsc --noEmit` clean, `vitest run` 62 tests pass, `vite build` green.

### 26. The contacts header counted the page, not the list (issue 6, first half)
- Symptom: the contacts screen read "500 / 500" while the workspace held 1,583 contacts.
- Root cause: the header divided the visible rows by `contacts.length`, and `contacts` is one
  page of 500 rows, so the page size was presented as the size of the list. The other agent's
  merged commits removed the second capped company load, but the count still came from the page.
- Related: #5 (companies) has the same shape but not the same bug - companies loads the whole
  set, so its count is truthful and its problem is the size of the load.
- Fix: this commit — `countContacts` asks the store for the real count with the same
  `isDeleted == false` filter the list uses, the page and the count are fetched together under
  the existing request guard, and `formatVisibleOfTotal` renders the pair. A total that lags
  behind the rows is raised to the visible count instead of printing a number smaller than what
  is on screen.
- Verified: `src/lib/formatting.test.ts`, five cases (page against a larger total, the old
  "500 / 500" shape rejected, a stale total raised, a missing total, an empty filtered list);
  `tsc --noEmit` clean, `vitest run` 69 tests pass, `vite build` green.
- Still open for #6: the rows themselves are not paginated from the server, so the screen still
  loads the newest 500 while the header counts the whole list. Until the pagination design below
  lands, the pagination footer under the table still pages that loaded window, so the header and
  the footer are measuring different things - the header is the truth about the list, the footer
  about the window. It is the visible half-state, and it is why pagination is one change rather
  than three.

### 27. Spreadsheet parsing ran on the main thread (issue 13, CSV half)
- Symptom: a large sheet froze the page while it parsed - no spinner, no scroll, no cancel.
- Root cause: all three CSV paths in `importService` called `Papa.parse` inline on the main
  thread: the file upload, the Google Sheets fetch and the pasted table.
- Fix: this commit — `src/lib/csvParse.ts` runs the same `Papa.parse` call inside a module
  worker (`csvParse.worker.ts`) and resolves with `{fields, rows}`; where `Worker` does not
  exist, and if a worker fails to start, it parses on the main thread so an import never fails
  because of the optimisation. All three call sites now go through it.
- Verified: `src/lib/csvParse.test.ts`, four cases (headed sheet, empty-line skipping, pasted
  delimiter guessing, Arabic headers); the existing `crm-core` contract test that parses the
  78-row Cairo hospitality TSV still passes, which is the end-to-end proof that the refactor
  did not change what the mapper receives. `tsc --noEmit` clean, `vitest run` 73 tests pass,
  `vite build` green.
- Follow-up: the XLSX half landed separately in `4616df3` (another agent, same pattern: worker
  plus main-thread fallback, the file's bytes kept on the parsed data so a sheet switch
  re-parses them off the main thread). #13 is closed.


## Pagination design for #5 and #6, to do with the screen available

Today both screens load a fixed window and filter, search and sort it in the browser:
companies load every row (1,755 now, capped at 5,000) and contacts load 500. That is why
search covers the whole list, and it is also why the load is heavy. Server-side pagination
alone would shrink search to the current page, which is a regression, so the three have to
move together:

1. Query layer: extend the API with the filters these two screens already expose - search
   text (normalised, `ilike` over the same haystack columns the client builds today), sector,
   country, governorate, city, language, whatsapp, primary - plus the existing orderBy/limit.
   The client's `buildSearchText` haystack already exists; the API needs the matching column.
2. Rows: `listCompaniesPage` / `listContactsPage` take `{limit, cursor}` and return the page
   plus the total from the same query, so the count and the rows can never disagree.
3. Screen: the page-size control drives `limit`; the cursor replaces the client-side slice;
   filter and search changes reset the cursor to the first page.
4. Testable without a browser: the page/total pair, cursor advance and reset, and the search
   normalisation against a fixture set. The rendered behaviour still needs one look.

Doing 1-2 without 3 would leave search broken; doing 3 without 1-2 would page through a
window that is already wrong. They are one change, and they need the screen.

### 29. A dialog let the keyboard walk out into the page behind it (issue 12, third slice)
- Symptom: with a dialog open, Tab moved focus into the controls behind the overlay, and closing
  the dialog left focus at the top of the document.
- Root cause: the `Dialog` primitive had Escape, the scroll lock, `role="dialog"` and
  `aria-modal`, but no focus management at all - nothing took focus on open, nothing cycled it,
  nothing gave it back.
- Fix: `useFocusTrap` (this commit and the one before it) — on open the panel takes focus (the
  first focusable control, or the panel itself), Tab and Shift+Tab cycle inside it, and on
  close focus returns to the element that opened it. `Dialog` and `ConfirmationDialog` use it,
  and so does the command palette, which is a dialog too and had the same gap.
- Verified: `tsc --noEmit` clean, `vitest run` 76 tests pass, `vite build` green, and a guard
  case fails if the trap, the focus restore or `aria-modal` disappears from the primitive. The
  keyboard walk itself is in the verification queue - it needs a screen.

### 30. The toast close control was an unlabelled icon (issue 12, fourth slice)
- Symptom: a screen reader announced the toast's dismiss control as an unnamed button.
- Root cause: the toast region had `aria-live="polite"` but no role, and its close button was
  an `X` icon with no accessible name.
- Fix: this commit — the region is `role="status"` with `aria-live="polite"`, and the close
  button takes its label from `common.close` in both languages.
- Verified: `tsc --noEmit` clean, `vitest run` 77 tests pass, `vite build` green.

### 31. RTL discipline held only by habit (issue 12, fifth slice)
- Finding: the app has no physical direction utilities at all - no `ml`/`mr`/`pl`/`pr`, no
  `text-left`/`text-right`, no absolutely placed `left`/`right`. That is why the Arabic layout
  mirrors correctly, but nothing stopped the next edit from breaking it.
- Fix: this commit — a guard case fails on any physical direction utility inside a className, so
  a mirrored layout cannot regress silently.
- Verified: `vitest run` 78 tests pass; `tsc --noEmit` clean.

### 32. The command palette announced its list only visually (issue 12, sixth slice)
- Symptom: a screen reader on the palette's search field read a text box, not a combobox, and
  did not say which option the arrow keys had moved to.
- Root cause: the palette was built with a listbox and options but the input carried no combobox
  relationship to them.
- Fix: this commit — the field is `role="combobox"` with `aria-expanded`, `aria-controls`,
  `aria-autocomplete="list"` and `aria-activedescendant` pointing at the highlighted option, and
  every option has the id that points to it.
- Verified: `tsc --noEmit` clean, `vitest run` 78 tests pass, `vite build` green. The announcement
  itself needs a screen reader, so it joins the verification queue.

### 33. Raw buttons had no visible keyboard focus (issue 12, seventh slice)
- Symptom: tabbing through a view passed over links, cards and row actions with no visible focus.
- Root cause: 44 of the 45 raw `<button>` elements left in the views carry their own class strings
  and most never declared a focus ring; only the shared primitives did.
- Fix: this commit — one rule in `src/index.css` gives any button without its own `focus-visible:`
  utility a 2px ring in the ring token, offset by 2px. Scoping it that way leaves every designed
  ring alone, and it is one change rather than 44 edits inside files another tool is also editing.
  A guard case fails if the rule disappears.
- Verified: `tsc --noEmit` clean, `vitest run` 79 tests pass, `vite build` green. The ring itself
  needs a screen, so it joins the verification queue.

### 34. The palette's empty state said nothing useful
- Fix: this commit — `app.paletteEmpty` now reads "لا توجد شاشة بهذا الاسم" / "No screen matches
  that name" instead of a bare "no results", so the message says what was searched.
- Verified: `tsc --noEmit` clean, `vitest run` 79 tests pass, `vite build` green.

## Open — platform controls

| # | Control | Where | Status |
|---|---|---|---|
| 8 | native `<select>`: the OS dropdown and its arrow | all filters and forms via `Select` | **fixed in substance, decision recorded** — the dependency question was answered by not adding one: `Select` is a hand-written listbox in a portal with keyboard navigation, RTL-aware placement that clamps and flips, a hidden input carrying the value for submit, and (since the commit above) Arabic-normalised type-ahead. Adding `@radix-ui/react-select` would replace working code with a library for no behaviour it does not already have. |
| 9 | raw file input | imports page | **fixed** in `42219e4` (`FilePicker` primitive; focus ring, Enter/Space, drag and drop) |
| 10 | scrollbars inside our own surfaces | tables, boards, panels | **fixed** in `a3f1a44` (thin themed scrollbars on our scroll containers; page scrollbar stays native) |
| 11 | autofill fills | every form | **fixed** in `a3f1a44` (token-safe inset shadow, text and caret colour) |
| 12 | native validation bubbles | every form with `required` | **fixed** in the commit that adds `components/ui/Form.tsx` (`noValidate`, `aria-invalid`, one `role="alert"` message naming the missing fields) |
| 13 | checkbox / radio / switch | `Checkbox` exists, `Switch` exists, no radio is used anywhere | **closed** — nothing renders a radio, so no primitive is needed |
| 14 | textarea resize handle | `Textarea` primitive | **fixed** — vertical resize only, capped at `50vh`, guarded by a test |

Guard: `src/components/ui/primitives.guard.test.ts` fails, naming file and line, when a raw
`input`, `select` or `textarea` appears outside `components/ui`, or when a raw input carries
`number`, `date`, `time`, `datetime-local`, `month` or `week`.

## Open — consistency

| # | Symptom | Decision | Status |
|---|---|---|---|
| 15 | language toggle in both the header and the sidebar footer | one control, in the footer | **fixed** in `eb9c3ca` |
| 16 | sorting by a toolbar direction button and by the column head | column head wins | **fixed** in `eb9c3ca` |
| 17 | header compared control by control against the reference | — | **fixed** in the commit that adds the search trigger and `CommandPalette` (entry 22) |
| 18 | section headers inside cards are still ours | — | **fixed** in the commit that adopts `CardTitle`/`CardDescription` in the cards (entry 23) |

## Open — GitHub issues on Mostafa-SAID7/aqar-crm

Pulled at 07:19. None of these is fixed by the work above; each is listed so nothing is lost.

| Issue | Title | State on main today |
|---|---|---|
| #5 | Replace the companies 5,000-row client-side load with server-side pagination | **open** — the client load is unchanged |
| #6 | Make contacts loading paginated and stop fetching a second capped company dataset | **open** — a branch exists (`codex/performance-contacts-related-companies-issue-6`), not merged |
| #7 | Split route screens and heavy dependencies into lazy chunks | **done** in `2b04d0e` — route screens are their own chunks |
| #8 | Reduce dashboard query fan-out | **partly** — `aff824f` de-duplicates in-flight metric queries and instruments them; the fan-out itself is unchanged |
| #9 | Request cancellation and stale-response protection | **done** in `eb08b18` — a sequence guard drops superseded responses; it is not network cancellation |
| #10 | Complete the global application header | **done** in `b79f859` — control order, search trigger and palette |
| #11 | Centralize page headers, filters, tables, dialogs, feedback | **partly** — `Card`/`CardTitle`, `Form`, `Tooltip`, `TabNav`, `Input` variants and `CommandPalette` are shared now; page headers and tables are still per screen |
| #12 | Accessibility and responsive audit across routes | **open** — palette, tablists and icon buttons carry roles and labels; no full audit |
| #13 | Move spreadsheet parsing off the main thread | **open** |
| #14 | Separate type-checking from linting, repeatable CI | **done** — `.github/workflows/ci.yml` runs tsc, ESLint on the rules, the test suite and the build on every PR and push to main |
| #15 | Audit asset delivery, font loading, cache strategy | **done** in `397d908` and the font commits around it — hashed assets are immutable-cached and the unused font family is gone |
