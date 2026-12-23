---
name: web-design-guidelines
description: Review user interface code and the served page for accessibility, usability, forms, responsive behavior, bilingual locale issues, and the metadata and navigation a server-rendered page must ship.
---
# Web Design Guidelines

## Purpose and scope

Owns the interface review: accessibility, usability, forms, states, responsive behavior, direction, and what the served HTML actually contains. It reviews and reports; it does not own the visual direction (`frontend-design`), the copy and translation keys (`arabic-ux-content`), the journey a screen belongs to (`frontend-product-flow-architect`), or the performance budget (`performance-and-seo`).

## When to activate

- A review of a screen, a component, a form or a flow before it lands.
- A new route, a moved route, or a page that renders correctly but ships nothing a crawler or a screen reader can read.
- A report of a keyboard trap, a focus loss, a contrast problem, a broken RTL layout or a touch target that is too small.
- Any change to a shared primitive, because the defect then exists on every screen that composes it.

## Required investigation

1. Read the component and the primitives it composes (`packages/ui` exports in the current tree; inspect actual ownership rather than assuming the transitional `src/components/ui` path), not the screenshot alone.
2. Read the served HTML for the route, because a client-rendered review cannot see what the server returns.
3. Read the audit that already exists: `scripts/a11y/audit.mjs` walks the covered routes with a required `core` subset and checks axe, horizontal overflow and transitions over 0.3 s; `pnpm audit:a11y` is the command.
4. Read `src/lib/performance.guard.test.ts` for the structural assertions a UI change can break, including the Arabic font preload.
5. Read `packages/design-tokens/tokens.css` and `packages/ui/src/styles/primitives.css` before proposing a value: a literal in a screen fails `scripts/check-style-layer.mjs`.
6. For broad UI critique or a requested design polish, use `impeccable` and/or `ui-ux-pro-max` as routed by `AGENTS.md`. Run Impeccable against the relevant project paths, not only a guessed root `src/` path. Verify every finding against source, rendered behavior, locale direction, and existing guards before reporting or fixing it; a heuristic preference alone is not an accessibility defect.

## Engineering principles

- **Review the requested files and their surrounding components.** A component reviewed alone hides the layout it breaks.
- **Report the concrete issue, the location, the user impact and the correction.** A verdict without a location cannot be fixed.
- **Accessibility is a defect class, not a preference.** A missing label, a keyboard trap or a contrast failure is a bug with a user who cannot proceed.
- **Both directions are first-class.** RTL and LTR are checked separately, never inferred from one.
- **Preserve what exists**: translation keys and design tokens are contracts, and a review does not rename them for taste.

## Implementation guidelines

**What to check in the code.** Semantic structure, keyboard access and focus order, labels and validation, error and empty states, contrast, touch targets, reduced motion, image alternatives, responsive behavior and locale formatting. Check RTL and LTR separately, including mixed text, numbers, dates, currency and icons.

**What to check in the served output.** A review of a client-rendered SPA inspects components; a review of a server-rendered app inspects what the server actually returns. Check the served HTML for a page, not only the React tree:

- Heading order and landmark structure in the initial HTML, before hydration adds anything.
- `title`, meta description, canonical URL and Open Graph tags per route and per locale. In the target apps this is `generateMetadata`, and a route that renders fine but ships an empty title is a defect.
- Focus after client-side navigation: a route change moves focus and announces the new page, and a streamed section that arrives late is announced through `aria-live` rather than silently appearing.
- The skip link, the current-page state in navigation, and back/forward behaviour that restores scroll and form state.
- Signs of a hydration mismatch: content that flashes, resets, or differs between the served HTML and the first client render. A mismatch is a correctness bug even when it looks harmless.
- Loading, error and empty states reachable by keyboard and readable by a screen reader, including the error boundary's fallback.

Check RTL and LTR on the served page for each app: direction, mirrored icons and numerals are decided by the document, not only by a component.

**How to report.** One finding per item: the location, what a user experiences, the standard or rule it violates, and the correction. Order by severity, and separate "fails" from "worth improving".

### What fails the audit, and where it looks

The line is axe's own severity and nowhere else (`scripts/a11y/gate.mjs`):

| Impact | Effect |
|---|---|
| `serious`, `critical` | Fails the job, and the audit exits 1 |
| `moderate`, `minor` | Reported in `docs/a11y/a11y-audit.md`, does not fail |
| unnamed controls, targets under 24px, translation leaks, horizontal overflow | Reported, does not fail |

That split is deliberate: a gate that failed on everything would keep the legacy app red for weeks over unnamed controls and undersized targets, and the job would be switched off. The exit code is the contract - 0 when every audited route is free of serious and critical findings, 1 when one is - and only routes the run actually audited count, because an app with no base URL configured is skipped before it is recorded.

The viewport matrix is `WIDTHS` in `scripts/a11y/audit.mjs`: 320, 360, 375, 390, 430, 768, 820, 1024, 1280, 1440 and 1920, at a height of 900. Every audited route is opened at each of the eleven widths for the horizontal-overflow check, screenshots are captured at 1440 and 375 in both directions, and a finding names the width it happened at. A route that breaks only at 320 is still a finding: 320 is the narrowest phone the product supports, not a rounding error.

Coverage is a gate of its own. An app under `apps/` that the run neither audits nor excludes fails the coverage check, and an exclusion carries the reason it exists as `name=reason` in `A11Y_APP_EXCLUDE`, so a route nobody opened cannot quietly drop out of the report.

## Anti-patterns

- A style preference presented as an accessibility defect.
- A contrast complaint with no measured ratio and no element named.
- Reviewing the React tree and calling the page reviewed.
- Checking one direction and assuming the other.
- A finding that says "improve accessibility" without saying where or how.
- Proposing a new token, a new primitive or a new translation key to fix a defect that an existing one already covers.
- Reporting a hydration mismatch as cosmetic.
- Reviewing a route that the audit already covers without running the audit.

## Security considerations

- A screen that hides a control is not a screen that enforces a rule. Never accept "the button is hidden" as an authorization answer; the handler behind it decides.
- An error state that prints a stack trace, a query or an internal path is a disclosure. Report it as a defect, not as a debugging aid left in place.
- A link that carries a token, a session or a workspace identifier in the query string is a leak waiting for a screenshot; report it.
- Alt text, `title` attributes and placeholders end up in exports, screenshots and support threads. Never ask for a customer name, a phone number or a deal value to be added to one.
- The audit runs against a local or preview deployment with synthetic data, never against production with customer rows on screen.

## Testing and validation

- Run `pnpm audit:a11y` and report the routes covered and the ones outside the `core` subset.
- Run the unit suite for the structural guards (`src/lib/performance.guard.test.ts`), and `pnpm check:style` when a layout or a token changed.
- Keyboard-walk the flow: tab order, focus visible, escape from every overlay, and focus returned where the user left it.
- Check both directions on a narrow and a wide viewport, and state which routes were checked and which were not.

## Definition of done

- Every finding has a location, a user impact and a correction, ordered by severity.
- The audit ran, and its coverage is stated rather than implied.
- Both directions were checked on a real render.
- No style preference is filed as a defect, and no existing key, token or primitive was renamed for taste.
- What was not verified is named, and nothing was claimed as checked that did not run.

## Related skills

`frontend-design` for the visual direction, `arabic-ux-content` for copy, direction and translation keys, `performance-and-seo` for metadata, budgets and the font preload, `frontend-product-flow-architect` for where the screen belongs.
