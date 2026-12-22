Closing #12.

The issue asked for a route-by-route keyboard and screen-reader audit, the fixes it finds, and
automated coverage for the classes of failure that can be caught automatically. All three are on
`main`.

**The audit** is `scripts/a11y/audit.mjs`, run with `bun run audit:a11y`. It drives a real Chrome
against the local rig, signs in through the real login form, and records 39 screen passes: axe-core
(WCAG 2.0/2.1 A and AA plus best-practice) in Arabic/RTL, English/LTR and the light theme, page
overflow at 320/375/768/1024/1280/1440, the first 30 Tab stops per screen with whether each draws a
focus ring, interactive nodes with no accessible name from the accessibility tree, touch targets under
24x24, a dialog pass (focus in, trap holds, Escape returns focus), the Kanban board without a drag,
reduced motion, and any text that is still a translation key. The record and 40 screenshots are in
`docs/a11y/a11y-audit.json`, `docs/a11y/a11y-audit.md` and `docs/a11y/screens`.

**What it found, before → after:** 114 → 0 `label-content-name-mismatch`, 105 → 0 `color-contrast`,
40 → 0 `button-name` (critical), 9 → 0 `aria-progressbar-name`, 3 → 0 `nested-interactive`,
9 → 0 `heading-order`, 8 → 0 `region`, 1 → 0 `landmark-one-main`. Serious and critical findings are
zero across all 39 passes.

Three of those were the kind a customer hits rather than a linter:

- every custom dropdown in the app announced as an unnamed combobox, so a screen-reader user could
  open a filter and not know what it filtered;
- the Kanban card's open-company and advance-stage controls had no accessible text, which is the
  pipeline itself for anyone not using a mouse;
- a company's website status printed `companies.websiteStatuses.has` on screen, because the value was
  interpolated straight into the translation function and production data carries `has`.

Also fixed: the light theme's coloured text was the fill token used as text (2.7–3.8:1); text variants
derived from the same hues now carry it, and the fill tokens are untouched. The sidebar group titles
went from 2.87:1 to full strength, decided on a before/after crop.

**Automated coverage:** `tests/a11y-static.test.ts` runs seven source rules on every pull request
(alt text, no click on a bare div, no positive tabindex, no `outline-none` without a focus style,
coloured text through its `-text` variant, every progressbar named, the audit wired in), with
`a11y-ok: <reason>` required for an exception. `Progress` now requires a label and `EmptyState` takes
a heading level, so two of these classes are type errors now.

**Still open, deliberately:** 281 touch targets under 24x24 (156 of them the table's "عرض التفاصيل"
at 74x21, which changes row density and is the owner's call), and 14 unnamed nodes that appear only in
the English accessibility-tree walk. Both are in the PR body with counts.
