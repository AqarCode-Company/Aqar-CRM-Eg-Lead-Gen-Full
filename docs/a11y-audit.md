# Accessibility and responsive audit

Generated 2026-12-18T19:54:17.995Z by `scripts/a11y/audit.mjs` against http://127.0.0.1:3000.

## Summary

- Screens audited: 39
- Serious or critical axe findings: 0
- Screens with page-level horizontal overflow: Companies (table), Contacts, Opportunities (board), Websites, Dashboard (en/LTR), Companies (table) (en/LTR), Company detail (en/LTR), Contacts (en/LTR), Opportunities (board) (en/LTR), Follow-ups (en/LTR), Imports (en/LTR), Reports (en/LTR), Settings (en/LTR), Companies (table) (light), Contacts (light), Opportunities (board) (light)
- Interactive nodes with no accessible name: 14
- Tab stops drawing no focus ring: 796
- Targets under 24x24: 385
- Rendered translation keys: 0
- Dotted identifiers that are not keys: 0

## Per screen

| Screen | axe serious/critical | axe total | overflow | no focus ring | unnamed | small targets |
| --- | --- | --- | --- | --- | --- | --- |
| Dashboard | 0 | 0 | none | 22 | 0 | 7 |
| Companies (table) | 0 | 0 | 1024px, 1280px, 1440px | 20 | 0 | 37 |
| Company detail | 0 | 0 | none | 22 | 0 | 6 |
| Contacts | 0 | 0 | 320px, 375px, 768px, 1024px | 20 | 0 | 31 |
| Opportunities (board) | 0 | 0 | 320px, 375px, 768px, 1024px, 1280px, 1440px | 20 | 0 | 12 |
| Activities | 0 | 0 | none | 22 | 0 | 29 |
| Follow-ups | 0 | 0 | none | 20 | 0 | 4 |
| Imports | 0 | 0 | none | 21 | 0 | 2 |
| Reports | 0 | 0 | none | 20 | 0 | 4 |
| Settings | 0 | 0 | none | 22 | 0 | 1 |
| Prospects | 0 | 0 | none | 20 | 0 | 5 |
| Competitors | 0 | 0 | none | 20 | 0 | 4 |
| Assistant | 0 | 0 | none | 22 | 0 | 10 |
| Campaigns | 0 | 0 | none | 22 | 0 | 4 |
| Jobs | 0 | 0 | none | 22 | 0 | 5 |
| Social | 0 | 0 | none | 20 | 0 | 4 |
| Websites | 0 | 0 | 768px, 1024px | 20 | 0 | 4 |
| Channels | 0 | 0 | none | 22 | 0 | 4 |
| Work matching | 0 | 0 | none | 22 | 0 | 4 |
| Style guide | 0 | 0 | none | 22 | 0 | 1 |
| Dashboard (en/LTR) | 0 | 0 | 320px, 375px, 768px | 21 | 1 | 7 |
| Companies (table) (en/LTR) | 0 | 0 | 320px, 375px, 768px | 20 | 4 | 28 |
| Company detail (en/LTR) | 0 | 0 | 320px, 375px, 768px | 21 | 1 | 9 |
| Contacts (en/LTR) | 0 | 0 | 320px, 375px, 768px | 20 | 3 | 30 |
| Opportunities (board) (en/LTR) | 0 | 0 | 320px, 375px, 768px | 20 | 1 | 12 |
| Follow-ups (en/LTR) | 0 | 0 | 320px, 375px, 768px | 20 | 1 | 4 |
| Imports (en/LTR) | 0 | 0 | 320px, 375px, 768px | 21 | 1 | 5 |
| Reports (en/LTR) | 0 | 0 | 320px, 375px, 768px | 20 | 1 | 4 |
| Settings (en/LTR) | 0 | 0 | 320px, 375px, 768px | 21 | 1 | 4 |
| Dashboard (light) | 0 | 0 | none | 22 | 0 | 7 |
| Companies (table) (light) | 0 | 0 | 1024px, 1280px, 1440px | 20 | 0 | 37 |
| Company detail (light) | 0 | 0 | none | 22 | 0 | 6 |
| Contacts (light) | 0 | 0 | 320px, 375px, 768px, 1024px | 20 | 0 | 31 |
| Opportunities (board) (light) | 0 | 0 | 320px, 375px, 768px, 1024px, 1280px, 1440px | 20 | 0 | 12 |
| Follow-ups (light) | 0 | 0 | none | 20 | 0 | 4 |
| Imports (light) | 0 | 0 | none | 21 | 0 | 2 |
| Reports (light) | 0 | 0 | none | 20 | 0 | 4 |
| Settings (light) | 0 | 0 | none | 22 | 0 | 1 |
| Login | 0 | 0 | none | 4 | 0 | 0 |

## Violations

## Dialogs

- {"opener":"إضافة سريعة","opened":true,"focusMovedIn":true,"trapHolds":true,"escapeReturns":true,"notes":[]}
- {"opener":"إضافة شركة","opened":true,"focusMovedIn":true,"trapHolds":true,"escapeReturns":true,"notes":[]}

## Kanban without a drag

{
  "cards": 0,
  "withAdvanceAction": 8,
  "reachable": false,
  "notes": [
    "the next-stage button was not associated with its opportunity card stage selector"
  ],
  "advanceNames": [
    "المرحلة التالية",
    "المرحلة التالية",
    "المرحلة التالية"
  ]
}

## Reduced motion

{
  "slowCssTransitions": []
}

## Screens

JPEGs at 1440 and 375 in `docs/a11y/screens`, RTL and LTR.