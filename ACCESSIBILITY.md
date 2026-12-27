# Accessibility

AqarCode CRM is a bilingual CRM that people use at work, in Arabic (RTL by default) and English
(LTR), often for long stretches of data entry. A screen that cannot be reached by keyboard, or whose
controls are announced without a name, is a screen someone cannot do their job on. This document says
what the project checks, what it expects from a contribution, and what it does not yet know.

## Priorities

- Both directions equally. Every layout, control and message has to work in Arabic RTL and English
  LTR, not one direction with the other adapted afterwards.
- Keyboard reachability. Every control is reachable and operable without a mouse, including dialogs
  (focus moves in, Tab stays inside, Escape returns focus to the opener) and the Kanban board (a card
  changes stage without a drag).
- Accessible names. A control is announced by what it does, not by its icon.
- Readability at every width the app runs at, from a 320 px phone to a 1440 px desktop, with no
  page-level horizontal overflow.
- Contrast, target size, and respect for a reduced-motion preference.

WCAG 2.1 AA is the target the audit measures against: it runs the axe rulesets for WCAG 2.0 and 2.1
levels A and AA, with best-practice rules as advisory. That is an aim, not a conformance claim. The
checks are automated plus a scripted keyboard walk; no evaluation with assistive-technology users has
been recorded, so do not describe the product as conformant.

## How accessibility is checked

Two checks run on every pull request, and they catch different things.

- `tests/a11y-static.test.ts` runs inside `pnpm run test`. It reads the source under `src/` and fails on
  the failures that come back when someone copies an old screen: an image with no `alt`, a click
  handler on a bare `div` or `span` with no role and no tabindex, a positive `tabindex`, `outline-none`
  with no replacement focus style, a fill colour token used as text, and a progress bar with no name.
  A deliberate exception is written as `a11y-ok: <reason>` near the line, so it has to argue for itself
  in review.
- `pnpm run audit:a11y` (`scripts/a11y/audit.mjs`) drives Chrome through Puppeteer against the local rig
  and records, per route: axe violations, page-level overflow at 320, 375, 768, 1024, 1280 and 1440,
  the first 30 tab stops and whether each draws a focus ring, interactive nodes with no accessible
  name, targets under 24x24 CSS pixels, a dialog pass, the Kanban board without a drag, and a
  reduced-motion pass. It writes `docs/a11y/a11y-audit.md`, `docs/a11y/a11y-audit.json` and screenshots at 1440
  and 375 under `docs/a11y/screens`, in both directions. The screenshots are not committed.

The most recent recorded run is [docs/a11y/a11y-audit.md](./docs/a11y/a11y-audit.md), generated 2026-12-18 against
39 screens: no serious or critical axe findings and no horizontal overflow, 14 interactive nodes with
no accessible name, 404 targets under 24x24, and a Kanban check that recorded Enter on the focused
next-stage button not changing the displayed stage. Those numbers are that run's, not a standing claim;
the file is regenerated each time the audit runs.

## Contributor expectations

- Use the shared components rather than a raw control: `FormField` labels its control, `IconButton`
  requires a label, `Progress` requires one, and `EmptyState` takes a heading level. A click handler on
  a bare `div` or `span` is what the static test rejects.
- Check a screen in both directions and at both widths before you call it done. A change that only
  works in Arabic, or only on desktop, is not finished.
- For a user-facing change, run `pnpm run audit:a11y` against the rig and put RTL and LTR screenshots in
  the pull request. The pull request template asks for them. The audit rewrites the
  report, so commit it only when the change is meant to update it.
- If an exception is deliberate, write `a11y-ok: <reason>` where the rule fires instead of loosening
  the rule.

## Reporting an accessibility issue

Open an issue with the bug report template and the `area: accessibility` label. Useful context:

- the screen or route, and whether it was Arabic RTL or English LTR;
- what you did, what happened, and what you expected instead;
- the browser and operating system, when the problem is specific to one;
- any assistive technology you were using.

Screenshots or a recording help but are optional. Do not include customer data or credentials. You do
not need to say anything about yourself or a disability to file one.

## How issues are handled

Accessibility issues are triaged with the rest of the defect list and tracked in
[docs/reports/open-defects.md](./docs/reports/open-defects.md), which keeps each fixed defect with the commit that fixed
it. There is no published response time. A fix is verified the same way the defect was found: a
regression test where one can be written, and the browser audit for what a rendered screen does.

## Supported environments

- Chrome, driven by the audit at 1440 and 375 CSS pixels, in Arabic RTL and English LTR, in light and
  dark themes.
- Other browsers and assistive technologies are not covered by an automated run. A report from one is
  still worth filing, and the fix has to work there too.

## Known limitations

- Interactive nodes with no accessible name remain: 14 in the 2026-12-18 run, listed per screen in the
  audit report.
- Touch targets under 24x24 CSS pixels remain: 404 in the same run. The audit counts them per screen;
  they are not all fixed.
- The Kanban board's next-stage button did not change the displayed stage on Enter in that run, though
  every card had the action and was reachable.
- Screen-reader behaviour is verified through the accessibility tree for names and roles, not through a
  spoken walkthrough with a screen-reader user.
- No third-party or assistive-technology audit has been commissioned.

## Feedback on this statement

If something here is wrong, out of date, or describes a practice the project does not actually follow,
open an issue or send a pull request against this file. A barrier you hit in the product belongs in the
reporting section above, not here.
