# Accessibility and responsive audit

> **Snapshot freshness:** This report was generated at 2026-12-18T19:44:29.796Z. The audit harness and remediation commits were updated after this capture. Treat the numbers and screenshots below as a historical baseline only, not as verification of the current PR head. Re-run `npm run audit:a11y` against the latest branch and regenerate this report and screenshots before using them as merge evidence.


Generated 2026-12-18T19:44:29.796Z by `scripts/a11y/audit.mjs` against http://127.0.0.1:3000.

## Summary

- Screens audited: 39
- Serious or critical axe findings: 0
- Screens with page-level horizontal overflow: none
- Interactive nodes with no accessible name: 14
- Tab stops drawing no focus ring: 44
- Targets under 24x24: 281
- Rendered translation keys: 0
- Dotted identifiers that are not keys: 0

## Per screen

| Screen | axe serious/critical | axe total | overflow | no focus ring | unnamed | small targets |
| --- | --- | --- | --- | --- | --- | --- |
| Dashboard | 0 | 0 | none | 2 | 0 | 7 |
| Companies (table) | 0 | 0 | none | 2 | 0 | 37 |
| Company detail | 0 | 0 | none | 2 | 0 | 6 |
| Contacts | 0 | 0 | none | 2 | 0 | 31 |
| Opportunities (board) | 0 | 0 | none | 2 | 0 | 12 |
| Activities | 0 | 0 | none | 2 | 0 | 29 |
| Follow-ups | 0 | 0 | none | 2 | 0 | 4 |
| Imports | 0 | 0 | none | 3 | 0 | 2 |
| Reports | 0 | 0 | none | 2 | 0 | 4 |
| Settings | 0 | 0 | none | 2 | 0 | 1 |
| Prospects | 0 | 0 | none | 4 | 0 | 5 |
| Competitors | 0 | 0 | none | 2 | 0 | 4 |
| Assistant | 0 | 0 | none | 2 | 0 | 10 |
| Campaigns | 0 | 0 | none | 2 | 0 | 4 |
| Jobs | 0 | 0 | none | 2 | 0 | 5 |
| Social | 0 | 0 | none | 2 | 0 | 4 |
| Websites | 0 | 0 | none | 2 | 0 | 4 |
| Channels | 0 | 0 | none | 2 | 0 | 4 |
| Work matching | 0 | 0 | none | 2 | 0 | 4 |
| Style guide | 0 | 0 | none | 2 | 0 | 1 |
| Dashboard (en/LTR) | 0 | 0 | none | 0 | 1 | 7 |
| Companies (table) (en/LTR) | 0 | 0 | none | 0 | 4 | 28 |
| Company detail (en/LTR) | 0 | 0 | none | 0 | 1 | 9 |
| Contacts (en/LTR) | 0 | 0 | none | 0 | 3 | 30 |
| Opportunities (board) (en/LTR) | 0 | 0 | none | 0 | 1 | 12 |
| Follow-ups (en/LTR) | 0 | 0 | none | 0 | 1 | 4 |
| Imports (en/LTR) | 0 | 0 | none | 0 | 1 | 5 |
| Reports (en/LTR) | 0 | 0 | none | 0 | 1 | 4 |
| Settings (en/LTR) | 0 | 0 | none | 0 | 1 | 4 |
| Dashboard (light) | 0 | 0 | none | 0 | 0 | 0 |
| Companies (table) (light) | 0 | 0 | none | 0 | 0 | 0 |
| Company detail (light) | 0 | 0 | none | 0 | 0 | 0 |
| Contacts (light) | 0 | 0 | none | 0 | 0 | 0 |
| Opportunities (board) (light) | 0 | 0 | none | 0 | 0 | 0 |
| Follow-ups (light) | 0 | 0 | none | 0 | 0 | 0 |
| Imports (light) | 0 | 0 | none | 0 | 0 | 0 |
| Reports (light) | 0 | 0 | none | 0 | 0 | 0 |
| Settings (light) | 0 | 0 | none | 0 | 0 | 0 |
| Login | 0 | 0 | none | 1 | 0 | 0 |

## Violations

## Dialogs

- {"opener":"إضافة سريعة","opened":true,"focusMovedIn":true,"trapHolds":true,"escapeReturns":true,"notes":[]}
- {"opener":"إضافة شركة","opened":true,"focusMovedIn":true,"trapHolds":true,"escapeReturns":true,"notes":[]}

## Kanban without a drag

{
  "cards": 0,
  "withAdvanceAction": 17,
  "reachable": true,
  "notes": [],
  "advanceNames": [
    "المرحلة",
    "المرحلة التالية",
    "مرحلة الفرصة — إدارة سوشيال ميديا"
  ]
}

## Reduced motion

{
  "slowCssTransitions": []
}

## Screens

JPEGs at 1440 and 375 in `docs/a11y/screens`, RTL and LTR.