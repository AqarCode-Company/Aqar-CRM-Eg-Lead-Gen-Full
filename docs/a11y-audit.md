# Accessibility and responsive audit

Generated 2026-12-18T20:16:27.275Z by `scripts/a11y/audit.mjs` against http://127.0.0.1:3000.

## Summary

- Screens audited: 39
- Serious or critical axe findings: 4
- Screens with page-level horizontal overflow: none
- Interactive nodes with no accessible name: 17
- Tab stops drawing no focus ring: 0
- Targets under 24x24: 387
- Rendered translation keys: 0
- Dotted identifiers that are not keys: 0

## Per screen

| Screen | axe serious/critical | axe total | overflow | no focus ring | unnamed | small targets |
| --- | --- | --- | --- | --- | --- | --- |
| Dashboard | 0 | 0 | none | 0 | 0 | 7 |
| Companies (table) | 0 | 0 | none | 0 | 0 | 37 |
| Company detail | 1 | 1 | none | 0 | 1 | 6 |
| Contacts | 0 | 0 | none | 0 | 0 | 31 |
| Opportunities (board) | 0 | 0 | none | 0 | 0 | 12 |
| Activities | 0 | 0 | none | 0 | 0 | 31 |
| Follow-ups | 0 | 0 | none | 0 | 0 | 4 |
| Imports | 0 | 0 | none | 0 | 0 | 2 |
| Reports | 0 | 0 | none | 0 | 0 | 4 |
| Settings | 0 | 0 | none | 0 | 0 | 1 |
| Prospects | 0 | 0 | none | 0 | 0 | 5 |
| Competitors | 0 | 0 | none | 0 | 0 | 4 |
| Assistant | 0 | 0 | none | 0 | 0 | 10 |
| Campaigns | 0 | 0 | none | 0 | 0 | 4 |
| Jobs | 0 | 0 | none | 0 | 0 | 5 |
| Social | 0 | 0 | none | 0 | 0 | 4 |
| Websites | 0 | 0 | none | 0 | 0 | 4 |
| Channels | 0 | 0 | none | 0 | 0 | 4 |
| Work matching | 0 | 0 | none | 0 | 0 | 4 |
| Style guide | 0 | 0 | none | 0 | 0 | 1 |
| Dashboard (en/LTR) | 0 | 0 | none | 0 | 1 | 7 |
| Companies (table) (en/LTR) | 1 | 1 | none | 0 | 4 | 28 |
| Company detail (en/LTR) | 1 | 1 | none | 0 | 2 | 9 |
| Contacts (en/LTR) | 0 | 0 | none | 0 | 3 | 30 |
| Opportunities (board) (en/LTR) | 0 | 0 | none | 0 | 1 | 12 |
| Follow-ups (en/LTR) | 0 | 0 | none | 0 | 1 | 4 |
| Imports (en/LTR) | 0 | 0 | none | 0 | 1 | 5 |
| Reports (en/LTR) | 0 | 0 | none | 0 | 1 | 4 |
| Settings (en/LTR) | 0 | 0 | none | 0 | 1 | 4 |
| Dashboard (light) | 0 | 0 | none | 0 | 0 | 7 |
| Companies (table) (light) | 0 | 0 | none | 0 | 0 | 37 |
| Company detail (light) | 1 | 1 | none | 0 | 1 | 6 |
| Contacts (light) | 0 | 0 | none | 0 | 0 | 31 |
| Opportunities (board) (light) | 0 | 0 | none | 0 | 0 | 12 |
| Follow-ups (light) | 0 | 0 | none | 0 | 0 | 4 |
| Imports (light) | 0 | 0 | none | 0 | 0 | 2 |
| Reports (light) | 0 | 0 | none | 0 | 0 | 4 |
| Settings (light) | 0 | 0 | none | 0 | 0 | 1 |
| Login | 0 | 0 | none | 0 | 0 | 0 |

## Violations

### button-name (critical) on Company detail

Buttons must have discernible text

- `.bg-\[var\(--error-muted\)\]`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"

### color-contrast (serious) on Companies (table) (en/LTR)

Elements must meet minimum color contrast ratio thresholds

- `.hover\:bg-\[var\(--surface-muted\)\]\/70:nth-child(1) > td:nth-child(4) > .text-\[var\(--muted-foreground\)\]\/75.text-2xs`: Fix any of the following:   Element has insufficient color contrast of 3.74 (foreground color: #746f67, background color: #15120e, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.hover\:bg-\[var\(--surface-muted\)\]\/70:nth-child(2) > td:nth-child(4) > .text-\[var\(--muted-foreground\)\]\/75.text-2xs`: Fix any of the following:   Element has insufficient color contrast of 3.74 (foreground color: #746f67, background color: #15120e, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.hover\:bg-\[var\(--surface-muted\)\]\/70:nth-child(3) > td:nth-child(4) > .text-\[var\(--muted-foreground\)\]\/75.text-2xs`: Fix any of the following:   Element has insufficient color contrast of 3.74 (foreground color: #746f67, background color: #15120e, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.hover\:bg-\[var\(--surface-muted\)\]\/70:nth-child(4) > td:nth-child(4) > .text-\[var\(--muted-foreground\)\]\/75.text-2xs`: Fix any of the following:   Element has insufficient color contrast of 3.74 (foreground color: #746f67, background color: #15120e, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### button-name (critical) on Company detail (en/LTR)

Buttons must have discernible text

- `.bg-\[var\(--error-muted\)\]`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"

### button-name (critical) on Company detail (light)

Buttons must have discernible text

- `.bg-\[var\(--error-muted\)\]`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"

## Dialogs

- {"opener":"إضافة سريعة","opened":true,"focusMovedIn":true,"trapHolds":true,"escapeReturns":true,"notes":[]}
- {"opener":"إضافة شركة","opened":true,"focusMovedIn":true,"trapHolds":true,"escapeReturns":true,"notes":[]}

## Kanban without a drag

{
  "cards": 8,
  "withAdvanceAction": 8,
  "reachable": true,
  "notes": [
    "Enter on the focused next-stage button did not change the displayed card stage"
  ],
  "advanceNames": [
    "المرحلة التالية",
    "المرحلة التالية",
    "المرحلة التالية"
  ],
  "stageChanged": false
}

## Reduced motion

{
  "slowCssTransitions": []
}

## Screens

JPEGs at 1440 and 375 in `docs/a11y/screens`, RTL and LTR.