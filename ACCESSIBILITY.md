# Accessibility Statement

AqarCode CRM is a bilingual workplace CRM used for extended data entry in **Arabic (RTL default)** and **English (LTR)**. Any screen that cannot be operated by keyboard, or whose controls lack accessible names, blocks real work. This statement documents our priorities, automated checks, contributor expectations, and known gaps.

---

## Priorities

- **RTL & LTR parity:** Every layout, control, and message works equally in Arabic RTL and English LTR — never one direction patched after the fact.
- **Keyboard reachability:** Every control is operable without a mouse, including dialogs (focus enters, `Tab` stays trapped, `Escape` restores focus) and the Kanban board (stage changes without dragging).
- **Accessible names:** Controls announce what they do, not just an icon.
- **Responsive layout:** Clean readability from `320 px` mobile to `1440 px` desktop with zero page-level horizontal overflow.
- **Contrast, target size & motion:** Sufficient contrast, usable touch targets, and respect for `prefers-reduced-motion`.

> [!NOTE]
> **WCAG 2.1 AA is our target, not a conformance claim.** Automated checks plus a scripted keyboard walk run on pull requests, but no formal evaluation with assistive-technology users has been recorded yet.

---

## How Accessibility Is Checked

| Check | Tooling | What It Verifies |
|---|---|---|
| **Static source guard** | `tests/a11y-static.test.ts` (inside `pnpm run test`) | Scans `src/` for images missing `alt`, click handlers on bare `div`/`span`, positive `tabindex`, `outline-none` without replacement focus ring, fill tokens used as text, and unnamed progress bars |
| **Browser audit** | `pnpm run audit:a11y` (`scripts/a11y/audit.mjs`) | Drives Chrome via Puppeteer across the local rig: `axe-core` WCAG 2.0/2.1 A/AA rules, overflow at `320/375/768/1024/1280/1440`, first 30 tab stops + focus rings, unnamed controls, targets `< 24x24 px`, dialog focus trap, Kanban keyboard flow, and reduced motion |

- **Deliberate exceptions:** Mark inline with `a11y-ok: <reason>` so reviewers can evaluate the justification.
- **Latest recorded run:** [docs/a11y/a11y-audit.md](docs/a11y/a11y-audit.md) (2026-12-18, 39 screens) — `0` serious/critical axe violations, `0` horizontal overflow, `14` unnamed interactive nodes, `404` targets `< 24x24 px`, and one Kanban Enter-key stage update issue. Numbers reflect that specific run only.

---

## Contributor Expectations

- Use shared primitives (`FormField`, `IconButton`, `Progress`, `EmptyState`) instead of raw unlabelled controls.
- Verify every UI change in **both** Arabic RTL and English LTR across mobile and desktop widths.
- Run `pnpm run audit:a11y` against the local rig for user-facing changes and attach RTL/LTR screenshots to the PR.
- Add `a11y-ok: <reason>` for intentional exceptions instead of weakening the rule.

---

## Reporting an Accessibility Issue

Open an issue using the bug report template with the `area: accessibility` label. Include:

- Screen or route, and direction (`Arabic RTL` or `English LTR`).
- Steps taken, actual result, and expected result.
- Browser, OS, and any assistive technology used (when relevant).
- Optional screenshots or recording (never include customer data or credentials).

Issues are triaged alongside other defects and tracked in [docs/reports/open-defects.md](docs/reports/open-defects.md).

---

## Supported Environments

- **Automated coverage:** Chrome at `1440 px` and `375 px` in Arabic RTL and English LTR (light and dark themes).
- **Other environments:** Not yet covered by automation; bug reports remain welcome and fixes target cross-browser correctness.

---

## Known Limitations

| Area | Current Status (2026-12-18 run) |
|---|---|
| Unnamed interactive nodes | `14` nodes across audited screens |
| Small touch targets (`< 24x24 px`) | `404` targets counted across screens |
| Kanban keyboard action | Next-stage button reachable, but `Enter` did not update displayed stage in that run |
| Screen-reader walkthrough | Verified via accessibility tree, not yet by spoken walkthrough with assistive-tech users |
| Third-party audit | None commissioned |

---

## Feedback

If anything in this statement is inaccurate or outdated, open an issue or pull request against this file. Product barriers belong in the reporting section above.
