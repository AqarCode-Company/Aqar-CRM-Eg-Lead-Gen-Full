# Open defects

The canonical list. One entry per defect: the symptom in the user's words, the root cause,
the defects it shares a cause with, the commit that fixed it, and how it was verified.
Updated in the same commit as the fix.

Status values: **fixed**, **open**, **needs his call**.

## Fixed

### 45. "القائمة بتختفي تحت الفلاتر و"عرض 0-0 من 0" لوحدها"
- Symptom: on a short window the prospects list under the filters was gone - no header row, no empty
  message - and the pagination sat directly under the filters. Measured on the live page at 1280x560:
  `.crm-table-workspace` 0px, the table 2px, the header present in the DOM and clipped away. The same
  page at 1280x900 showed the header and the empty line normally.
- Root cause: the "table fills the frame" layout gives the table's scroll box `min-block-size: 0` and
  the shell `overflow: hidden`, so on a frame shorter than the fixed content the only thing that could
  give up height was the table: it shrank to nothing and took the header and the empty state with it.
  The empty state also lived inside the table body, so it disappeared with the table.
- Fix: no rows is now a state of its own. `ProspectsView` renders the shared `EmptyState` (the same
  centred "لا توجد بيانات" the audit log uses) in place of the table and the mobile cards, so the
  screen says what it means at any height. The table box keeps a floor (`--table-workspace-floor`: one
  header row and three rows) and the shell scrolls instead of clipping when the frame cannot hold the
  page.
- Verified: local rig (real Postgres, real API, seeded workspace), 1280x900 Arabic: 12 rows with the
  header and the pagination; a search matching nothing gives the centred empty state and "عرض 0-0 من
  0"; at 1280x560 the header stays visible and the page scrolls to the empty state and the pagination
  instead of losing them. tsc, tsc -p tsconfig.server.json, check-style-layer and check-docs clean.

### 44. "البحر الأحمر (128) واللستة فاضية"
- Symptom: the governorate filter read "البحر الأحمر (128)" while the list under it returned no rows.
- Root cause: the count beside each governorate and each source was read by its own query that applied
  no filters at all - only the workspace, the delete flag and the demo flag - while the list and the
  funnel were read under every filter. The badge could never follow the list, so any filter that
  narrowed the result left the number at its unfiltered value. The ids were also trimmed on the way in,
  so a stored id with a stray space matched in the count (which joins on the stored value) and matched
  nothing in the list (which compared the trimmed one).
- Fix: `prospectWhere(user, filters, except)` builds one clause for the list and, for each facet, the
  same clause without that facet's own dimension, so the number beside an option is exactly what
  picking it returns. Ids pass through as the database holds them (`identifier()` instead of `text()`),
  and an option the reader has already picked stays in its list with count 0 instead of vanishing and
  leaving the control reading "كل المحافظات" while it still narrows the list.
- Verified: on the local rig with real rows (البحر الأحمر 4, القاهرة 3, الأقصر 3, الإسكندرية 2): picking
  البحر الأحمر lists its 4 rows and the badge reads 4; adding a search that matches nothing gives "0
  سجل", 0 rows, and the governorate keeps its place in the list at 0 - before the change the same state
  read "البحر الأحمر (4)" over an empty list. `prospects.test.ts` pins the clause, its parameter
  numbering, the dropped dimension and the untrimmed id.
- Not verified: the live badge against his own workspace. His account signs in with Google only, the
  popup sign-in cannot complete in the agent's browser, and the only session available (the Meta
  reviewer account) has an empty workspace, so his 128 was not reproduced with his data. The count and
  the list are one query either way; the live check runs when his account can be opened.

### 43. "الفيد اللي فشل مش بيحاول تاني غير تاني يوم"
- Symptom: a channel feed whose pull failed stayed failed until the next day. The screen showed the
  error, the row looked as if it had just been read, and the only way to try again was «زامن الآن».
- Root cause: `channelFeedSync` wrote the failure into the same column a success writes -
  `last_synced_at = now()` - so a failed feed looked freshly read. `syncStaleFeeds` picks up only
  feeds whose `last_synced_at` is null or older than `STALE_AFTER_MINUTES` (180), so one failure
  pushed the next attempt out by three hours, and with the daily cron by a day. Nothing retried in
  between, and nothing recorded how often the feed had failed.
- Fix: the attempt is now recorded apart from the success (`0024_channel_feed_retries`).
  `last_synced_at` moves only on a success; `last_attempt_at`, `failure_count` and `next_attempt_at`
  carry the attempt. A failure schedules the next automatic attempt 5, 15, 60 and then 180 minutes
  out, so a feed that keeps failing is retried a few times and then settles at the ordinary
  staleness window instead of being hammered on every run. `syncStaleFeeds` asks one question - is
  `next_attempt_at` due - which also stops a failure from being mistaken for a fresh read. The
  scheduled run itself now fires every fifteen minutes through a Vercel schedule
  (`channel-sync-retry` in `vercel.json`), with the daily cron left in place as the floor, so a
  retry lands within the backoff rather than the next day. A feed that throws instead of answering
  is caught per feed, so one bad row cannot stop the others. The screen shows when the next
  automatic attempt is due.
- Verified: `channelFeedRetry.integration.test.ts` runs the real sync against a real database and a
  real HTTP server that answers one calendar and fails the other: the failed feed keeps a null
  `last_synced_at`, gets `failure_count = 1` and a due time five minutes out, the healthy feed
  syncs in the same run, a run one minute later selects nothing, and the run after the delay
  retries it with the next delay. Run by hand against a local database with three feeds - one
  healthy, one that had never worked, one whose channel went down after a good sync - the failed
  feed retried six minutes after the failure where the old rule would have waited three hours, and
  a run two minutes after a failure selected nothing. `retryDelayMinutes` is unit-tested for the
  escalation and the cap. tsc, tsc -p tsconfig.server.json, check-style-layer, check-docs and the
  full suite pass.

### 42. "A screen turns into the error card and nothing was wrong"
- Symptom: a route replaced itself with the error card while the rest of the app kept working, and
  "جرّب تاني" brought the route back. A bare rejected promise on `/companies` was enough to do it on
  the live build; a walk of 15 routes produced none, so the ordinary flow never trips it.
- Root cause: `ViewBoundary` listened to `window.unhandledrejection` and replaced the route with the card
  for every rejection it saw, whatever the reason. Everything that can reject in a browser lands on that
  window: an extension, a third-party script, a permission prompt the reader dismissed, a request the app
  itself cancelled. Any of them could blank a working screen, and the card blamed the app for it.
- Fix: the data layer marks its own rejections. `post` in `src/services/pgClient.ts` is where every read
  and write passes, so a failed call is marked there, and an aborted request is deliberately left
  unmarked because a cancellation is not a failure. `handleFirestoreError` rethrows as a new
  `ServiceError`, so it carries the mark over. `ViewBoundary` takes a route down only for a marked
  rejection that is a real `Error` with a stack, or for a chunk that is gone after a deploy; anything
  else goes to the console with `console.warn` and the route stays as it was.
- Verified: `boundaries.test.tsx` now dispatches what the browser delivers and both directions hold.
  With the old listener restored, the three "not ours" cases fail (a bare `Error`, a non-Error reason, an
  aborted request each replaced the route with the card); with the fix they keep the route, and a marked
  data-layer rejection still shows the card with the shell around it intact. `pgClient.test.ts` proves the
  transport marks a failed request and a refusal and leaves an abort alone. Full suite 732 passed, tsc
  clean, production build clean. The live probe on `aqar-crm-pink.vercel.app` runs when Vercel deploys
  this commit.

### 41. Form fields and search boxes had no accessible name
- Symptom: a screen reader announced the labelled fields on every screen by their placeholder,
  or as an unnamed edit box, and the two filter checkboxes on contacts were unnamed buttons.
- Root cause: `FormField` rendered a bare `<label>` next to the control with no `for`/`id` and no
  `aria-labelledby`, so nothing tied the visible text to the input; the search inputs carried only
  a placeholder; the contacts checkboxes passed no `aria-label`.
- Fix: `FormField` now generates an id, labels the control with `aria-labelledby`, and keeps
  `data-field-label` for the submit message; the search input takes its prompt as its name; the
  imports paste box and the two contacts filters are named. Two touch targets were also too small:
  the checkbox keeps its 16px box but gets a 24px hit area, and the sortable column headers get
  `py-1` so the whole header cell is tappable.
- Verified: a route-by-route audit in the local render (nine routes at 1440 and 390) now reports
  no unnamed controls and no page overflow anywhere; clicking 6px outside the checkbox toggles it.

### 40. "The header scrolls away and the scrollbar sits under all the rows"
- Symptom: on the companies grid the column headers left the screen with the rows, and the
  horizontal scrollbar was only reachable at the bottom of the whole data set.
- Root cause: every screen hand-wrote its own table wrapper, most with `overflow-x-auto` only, so
  the scroll box grew with the rows and nothing pinned the header.
- Fix: `Table` in `src/components/ui/Controls.tsx` is now the scroll box - `overflow-auto` with
  `overscroll-contain`, the rounded container, hairline border and card shadow, an optional
  `containerClassName` for the height, and a `data-scrolled` flag from its own scroll listener.
  `src/index.css` pins `.crm-table thead th` to the block start with the muted header background
  and adds a soft shadow under it once the body is scrolled. All seven hand-written tables
  (Companies, Contacts, Opportunities, Imports x2, Reports) now render through it, and the guard
  test fails on a raw `<table>` outside the primitive.
- Verified: local headless render at 1440 in both themes with the body scrolled (header pinned,
  shadow on), at 390 (scroll contained, page width unchanged), and the opportunity board table
  scrolling 1162px of rows inside a 626px box.
- Follow-up on his read that rows bled through the header edge in dark: they do not. The sticky
  cells were already opaque, but the `thead` behind them was 70% alpha on Companies and Contacts,
  so any header area without a cell background would have shown the row underneath. The `thead` is
  now solid and the scrolled shadow is slightly stronger; a pixel sample of the header band after
  the change is one flat colour in both themes. Opportunities uses stacked cards below `lg`, so the
  narrow screenshot shows cards rather than a table.

### 38. Escape from a dialog left focus on the body
- Symptom: closing the quick-add dialog with Escape dropped focus on `document.body`, so the next
  Tab started from the top of the page instead of the button that opened it.
- Root cause: the focus trap captured its restore target inside an effect, and by then the dialog's
  `autoFocus` field already had focus, so nothing outside the panel was recorded; the close restore
  then targeted a node that unmounted with the dialog. The command palette was unaffected because
  its field is focused on a timer after the trap mounts.
- Fix: `Dialog` records the opener during render, before the panel takes focus, and passes it to
  `useFocusTrap`; `captureRestoreTarget` (`focusRestore.ts`) keeps that opener when a later capture
  lands inside the panel, and the restore falls back to `[data-focus-return]` if the opener itself
  is gone.
- Verified: local headless render, Escape from quick add returns focus to "إضافة سريعة";
  `focusRestore.test.ts` covers the capture rules and the guard test pins the render-time capture.

### 39. The command palette repeated its section name on every row
- Symptom: "مساحة العمل" appeared under each of the first nine rows and "البيانات" under the next.
- Root cause: the section name was passed as the row `hint`, so it rendered as a trailing label.
- Fix: `PaletteItem` takes a `group`; the palette renders it once as a muted 10px heading above its
  rows, and rows carry only the icon and the name.
- Verified: local headless render shows three headings and ten rows.

### 36. "The first Tab goes into the menu, not the skip link"
- Symptom: pressing Tab on a fresh load landed on the sidebar's first nav button; the skip link
  only appeared after walking the whole menu.
- Root cause: the skip link was rendered inside the main column, and the sidebar `<aside>` comes
  first in DOM order, so it was never the first focusable element.
- Fix: the link is now the first child of the shell, ahead of the sidebar and the header.
- Verified: local headless render, first Tab focuses "تخطَّ إلى المحتوى" and Enter moves focus to
  `main#crm-main`; guard test asserts the link precedes `<aside>` in `AppShell.tsx`.

### 37. Arabic in a monospace slot renders with broken joins
- Symptom: the command palette's group hint under each row ("مساحة العمل") looked like two
  disconnected fragments with clipped descenders.
- Root cause: `font-mono-tech` sets JetBrains Mono first, and JetBrains Mono has no Arabic glyphs,
  so the fallback rendering was neither shaped nor measured correctly.
- Fix: `src/index.css` adds `'IBM Plex Sans Arabic'` after JetBrains Mono in that stack; digits and
  Latin stay monospaced, Arabic shapes properly.
- Verified: zoomed before/after of a palette row; guard test asserts the Arabic family stays in
  the mono stack. Also fixes the error boundary's message text, which is now Arabic prose.

### 35. "The screen is a wall of JSON when a request fails"
- Symptom: any failed API call replaces the whole app with a card containing the raw error
  payload, e.g. a JSON object with `error`, `authInfo`, `operationType` and `path` keys.
- Root cause: `formatAppError` in `src/lib/errors.ts` returned `err.message` verbatim unless the
  message happened to contain `operationType`, so any other JSON payload from the API was printed
  as-is.
- Fix: `formatAppError` now detects a JSON-object message, logs it to the console, and returns a
  plain sentence in both languages; the existing rules-rejection sentence is unchanged.
- Verified: `src/lib/errors.test.ts` (5 cases, including "never prints a raw JSON payload"),
  reproduced first on a local headless render of the signed-in shell.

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

## Verification checklist for when Vercel deploys again

Main has moved ahead of production since about 07:54 on 17 December (deployment rate limit), so
everything below is type-checked, tested and built but unseen. Work down the list; each line says
what to do and what a pass looks like. Anything that fails gets a defect entry with the commit.

**A. Header and palette** (b79f859, d97d62b)
1. Load any screen at 1440. Pass: between the sidebar toggles and the theme toggle sits a search
   field showing "بحث…" with a ⌘K chip; the old screen title is gone from the header.
2. Click it. Pass: a dialog opens with the field focused; Escape closes it and focus returns to
   the trigger. Fail: focus stays on the page behind, or Tab walks out of the dialog.
3. Type "شرك" and "الشركات". Pass: both filter the same rows; arrows move the highlight and the
   highlight is announced as the active option. Fail: nothing filters, or the highlight moves
   without the list scrolling to it.
4. Type a nonsense string. Pass: "لا توجد شاشة بهذا الاسم". Fail: an empty panel with no message.
5. At 390 width: pass the trigger is still usable, the ⌘K chip is hidden, the palette is full
   width and its list scrolls inside the panel.

**B. Card section headers** (e9e8487)
1. Dashboard, imports, settings at 1440 and 390. Pass: section titles inside cards are one step
   larger than before, with the muted description directly under the title and no clipping at 390.
2. Fail: a title wraps awkwardly, or a description sits beside the title instead of under it.

**C. Select type-ahead** (b8137df)
1. Companies filter with an Arabic list: type "احمد" (no hamza), "الاقصر" (bare alef), "شركه"
   (haa for taa marbuta), and a name containing tatweel. Pass: the matching option appears in all
   four. Fail: any of them returns the empty state.

**D. Forms** (dfb13bd, 599df1f)
1. Submit an empty required field in each of: add company, quick add, add contact, add opportunity,
   saved view, settings owner name, imports URL. Pass: our message appears above the fields naming
   them in Arabic, the empty control is outlined in the error colour, focus is on the first one,
   and the browser's own bubble never appears.
2. Fail: any browser bubble, or a message that names no fields.

**E. Tooltips** (c84e1b4, 2f68ed0)
1. Hover the sidebar footer language toggle and the header collapse control. Pass: the bubble is
   fully on screen, in Arabic, and flips rather than clipping at the edge.
2. Hover a row action at the bottom of the companies list and one inside a horizontally scrolled
   table. Pass: same - whole bubble, inside the viewport.

**F. Keyboard and focus** (31a4a4f, b50ca70, b99f6f3, b8111fd, 114fbb7, 131ad19)
1. Press Tab from a fresh load. Pass: a "تخطَّ إلى المحتوى" link appears first and moves focus to
   the content.
2. Tab through a view. Pass: every button shows a ring. Fail: a control takes focus with nothing
   visible.
3. Open any dialog, press Tab repeatedly. Pass: focus cycles inside the dialog only; Escape returns
   it to the button that opened it.
4. Trigger a toast. Pass: it announces once and its close control has a name in the accessibility
   tree.

**G. Textarea** (9099393)
1. Drag the textarea grip sideways in a form. Pass: it does not resize horizontally; vertically it
   grows and stops at half the viewport height.

**H. Contacts count** (518033d)
1. Open contacts. Pass: the header reads "N / 1,583" where N is the filtered count, not "N / 500".
   The pagination footer still pages the loaded 500 - that half-state is expected until the
   pagination design below lands.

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
