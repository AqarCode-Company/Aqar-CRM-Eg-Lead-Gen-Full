# Accessibility and responsive audit

Generated 2026-12-18T19:20:00.838Z by `scripts/a11y/audit.mjs` against http://127.0.0.1:3000.

## Summary

- Screens audited: 39
- Serious or critical axe findings: 93
- Screens with page-level horizontal overflow: none
- Interactive nodes with no accessible name: 42
- Tab stops drawing no focus ring: 44
- Targets under 24x24: 281

## Per screen

| Screen | axe serious/critical | axe total | overflow | no focus ring | unnamed | small targets |
| --- | --- | --- | --- | --- | --- | --- |
| Dashboard | 3 | 3 | none | 2 | 0 | 7 |
| Companies (table) | 2 | 2 | none | 2 | 0 | 37 |
| Company detail | 3 | 3 | none | 2 | 1 | 6 |
| Contacts | 2 | 2 | none | 2 | 0 | 31 |
| Opportunities (board) | 3 | 3 | none | 2 | 8 | 12 |
| Activities | 2 | 2 | none | 2 | 0 | 29 |
| Follow-ups | 2 | 3 | none | 2 | 0 | 4 |
| Imports | 3 | 3 | none | 3 | 0 | 2 |
| Reports | 2 | 3 | none | 2 | 0 | 4 |
| Settings | 3 | 3 | none | 2 | 3 | 1 |
| Prospects | 2 | 2 | none | 4 | 0 | 5 |
| Competitors | 2 | 3 | none | 2 | 0 | 4 |
| Assistant | 2 | 2 | none | 2 | 0 | 10 |
| Campaigns | 3 | 3 | none | 2 | 2 | 4 |
| Jobs | 2 | 3 | none | 2 | 0 | 5 |
| Social | 3 | 3 | none | 2 | 2 | 4 |
| Websites | 2 | 2 | none | 2 | 0 | 4 |
| Channels | 2 | 2 | none | 2 | 0 | 4 |
| Work matching | 2 | 3 | none | 2 | 0 | 4 |
| Style guide | 2 | 2 | none | 2 | 0 | 1 |
| Dashboard (en/LTR) | 3 | 3 | none | 0 | 1 | 7 |
| Companies (table) (en/LTR) | 2 | 2 | none | 0 | 4 | 28 |
| Company detail (en/LTR) | 3 | 3 | none | 0 | 2 | 9 |
| Contacts (en/LTR) | 2 | 2 | none | 0 | 3 | 30 |
| Opportunities (board) (en/LTR) | 3 | 3 | none | 0 | 9 | 12 |
| Follow-ups (en/LTR) | 2 | 3 | none | 0 | 1 | 4 |
| Imports (en/LTR) | 3 | 3 | none | 0 | 1 | 5 |
| Reports (en/LTR) | 2 | 3 | none | 0 | 1 | 4 |
| Settings (en/LTR) | 3 | 3 | none | 0 | 4 | 4 |
| Dashboard (light) | 3 | 3 | none | 0 | 0 | 0 |
| Companies (table) (light) | 2 | 2 | none | 0 | 0 | 0 |
| Company detail (light) | 3 | 3 | none | 0 | 0 | 0 |
| Contacts (light) | 2 | 2 | none | 0 | 0 | 0 |
| Opportunities (board) (light) | 3 | 3 | none | 0 | 0 | 0 |
| Follow-ups (light) | 2 | 3 | none | 0 | 0 | 0 |
| Imports (light) | 3 | 3 | none | 0 | 0 | 0 |
| Reports (light) | 2 | 3 | none | 0 | 0 | 0 |
| Settings (light) | 3 | 3 | none | 0 | 0 | 0 |
| Login | 0 | 2 | none | 1 | 0 | 0 |

## Violations

### aria-progressbar-name (serious) on Dashboard

ARIA progressbar nodes must have an accessible name

- `.space-y-1\.5:nth-child(1) > .h-2.overflow-hidden[role="progressbar"]`: Fix any of the following:   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute
- `.space-y-1\.5:nth-child(2) > .h-2.overflow-hidden[role="progressbar"]`: Fix any of the following:   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute
- `.space-y-1\.5:nth-child(3) > .h-2.overflow-hidden[role="progressbar"]`: Fix any of the following:   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute

### color-contrast (serious) on Dashboard

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Dashboard

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.px-2\.5`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Companies (table)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Companies (table)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `button[aria-label="التبديل إلى الإنجليزية"]`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### button-name (critical) on Company detail

Buttons must have discernible text

- `.bg-\[var\(--error-muted\)\]`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"

### color-contrast (serious) on Company detail

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Company detail

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.h-8`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.text-start`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Contacts

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Contacts

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `button[aria-label="التبديل إلى الإنجليزية"]`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### button-name (critical) on Opportunities (board)

Buttons must have discernible text

- `.flex-col.transition-colors.crm-kanban-lane:nth-child(2) > .p-2\.5.space-y-2.flex-1 > .group.p-3.cursor-grab > .h-8.ps-3.pe-2\.5`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `.flex-col.transition-colors.crm-kanban-lane:nth-child(3) > .p-2\.5.space-y-2.flex-1 > .group.p-3.cursor-grab:nth-child(1) > .h-8.ps-3.pe-2\.5`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `.flex-col.transition-colors.crm-kanban-lane:nth-child(3) > .p-2\.5.space-y-2.flex-1 > .group.p-3.cursor-grab:nth-child(2) > .h-8.ps-3.pe-2\.5`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `.flex-col.transition-colors.crm-kanban-lane:nth-child(3) > .p-2\.5.space-y-2.flex-1 > .group.p-3.cursor-grab:nth-child(3) > .h-8.ps-3.pe-2\.5`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"

### color-contrast (serious) on Opportunities (board)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Opportunities (board)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.px-2\.5`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Activities

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Activities

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `button[aria-label="التبديل إلى الإنجليزية"]`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Follow-ups

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### heading-order (moderate) on Follow-ups

Heading levels should only increase by one

- `h3`: Fix any of the following:   Heading order invalid

### label-content-name-mismatch (serious) on Follow-ups

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.text-2xs`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Imports

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Imports

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.h-8`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### nested-interactive (serious) on Imports

Interactive controls must not be nested

- `.border-dashed`: Fix any of the following:   Element has focusable descendants. Move them outside of the element, or remove them.

### color-contrast (serious) on Reports

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### heading-order (moderate) on Reports

Heading levels should only increase by one

- `h3`: Fix any of the following:   Heading order invalid

### label-content-name-mismatch (serious) on Reports

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.text-2xs`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### button-name (critical) on Settings

Buttons must have discernible text

- `div[data-field-label="اللغة"] > .ps-3.pe-2\.5.focus-visible\:border-\[var\(--accent\)\]`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `div[data-field-label="المنطقة الزمنية"] > .ps-3.pe-2\.5.focus-visible\:border-\[var\(--accent\)\]`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `div[data-field-label="عدد السجلات في الصفحة"] > .ps-3.pe-2\.5.focus-visible\:border-\[var\(--accent\)\]`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"

### color-contrast (serious) on Settings

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Settings

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.h-8`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.hover\:border-\[color-mix\(in_oklab\,var\(--ring\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Prospects

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Prospects

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `button[aria-label="التبديل إلى الإنجليزية"]`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Competitors

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### heading-order (moderate) on Competitors

Heading levels should only increase by one

- `h3`: Fix any of the following:   Heading order invalid

### label-content-name-mismatch (serious) on Competitors

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.text-2xs`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Assistant

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Assistant

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.h-8`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### button-name (critical) on Campaigns

Buttons must have discernible text

- `.w-32.ps-3.pe-2\.5:nth-child(2)`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `.w-32.ps-3.pe-2\.5:nth-child(3)`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"

### color-contrast (serious) on Campaigns

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Campaigns

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.h-8`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Jobs

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### heading-order (moderate) on Jobs

Heading levels should only increase by one

- `h3`: Fix any of the following:   Heading order invalid

### label-content-name-mismatch (serious) on Jobs

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.h-8`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### button-name (critical) on Social

Buttons must have discernible text

- `div[data-field-label="المنصة"] > .ps-3.pe-2\.5.hover\:border-\[var\(--muted-foreground\)\]\/60`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `div[data-field-label="العميل (شركة في الـCRM)"] > .ps-3.pe-2\.5.hover\:border-\[var\(--muted-foreground\)\]\/60`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"

### color-contrast (serious) on Social

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Social

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.text-2xs`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Websites

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Websites

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.px-2\.5`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Channels

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Channels

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.h-8`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Work matching

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### heading-order (moderate) on Work matching

Heading levels should only increase by one

- `h3`: Fix any of the following:   Heading order invalid

### label-content-name-mismatch (serious) on Work matching

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.px-2\.5`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Style guide

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Style guide

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.h-8`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### aria-progressbar-name (serious) on Dashboard (en/LTR)

ARIA progressbar nodes must have an accessible name

- `.space-y-1\.5:nth-child(1) > .h-2.overflow-hidden[role="progressbar"]`: Fix any of the following:   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute
- `.space-y-1\.5:nth-child(2) > .h-2.overflow-hidden[role="progressbar"]`: Fix any of the following:   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute
- `.space-y-1\.5:nth-child(3) > .h-2.overflow-hidden[role="progressbar"]`: Fix any of the following:   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute

### color-contrast (serious) on Dashboard (en/LTR)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(2) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(3) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Dashboard (en/LTR)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.px-2\.5`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Companies (table) (en/LTR)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(2) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(3) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.hover\:bg-\[var\(--surface-muted\)\]\/70:nth-child(1) > .py-2\.5:nth-child(4) > .text-\[var\(--muted-foreground\)\]\/75.text-2xs`: Fix any of the following:   Element has insufficient color contrast of 3.74 (foreground color: #746f67, background color: #15120e, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Companies (table) (en/LTR)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `button[aria-label="Switch to Arabic"]`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### button-name (critical) on Company detail (en/LTR)

Buttons must have discernible text

- `.bg-\[var\(--error-muted\)\]`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"

### color-contrast (serious) on Company detail (en/LTR)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(2) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(3) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Company detail (en/LTR)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.h-8`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.text-start`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Contacts (en/LTR)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(2) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(3) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Contacts (en/LTR)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `button[aria-label="Switch to Arabic"]`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### button-name (critical) on Opportunities (board) (en/LTR)

Buttons must have discernible text

- `.flex-col.transition-colors.crm-kanban-lane:nth-child(2) > .p-2\.5.space-y-2.flex-1 > .group.p-3.cursor-grab > .h-8.ps-3.pe-2\.5`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `.flex-col.transition-colors.crm-kanban-lane:nth-child(3) > .p-2\.5.space-y-2.flex-1 > .group.p-3.cursor-grab:nth-child(1) > .h-8.ps-3.pe-2\.5`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `.flex-col.transition-colors.crm-kanban-lane:nth-child(3) > .p-2\.5.space-y-2.flex-1 > .group.p-3.cursor-grab:nth-child(2) > .h-8.ps-3.pe-2\.5`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `.flex-col.transition-colors.crm-kanban-lane:nth-child(3) > .p-2\.5.space-y-2.flex-1 > .group.p-3.cursor-grab:nth-child(3) > .h-8.ps-3.pe-2\.5`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"

### color-contrast (serious) on Opportunities (board) (en/LTR)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(2) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(3) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Opportunities (board) (en/LTR)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.px-2\.5`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Follow-ups (en/LTR)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(2) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(3) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1

### heading-order (moderate) on Follow-ups (en/LTR)

Heading levels should only increase by one

- `h3`: Fix any of the following:   Heading order invalid

### label-content-name-mismatch (serious) on Follow-ups (en/LTR)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.text-2xs`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Imports (en/LTR)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(2) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(3) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Imports (en/LTR)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.h-8`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### nested-interactive (serious) on Imports (en/LTR)

Interactive controls must not be nested

- `.border-dashed`: Fix any of the following:   Element has focusable descendants. Move them outside of the element, or remove them.

### color-contrast (serious) on Reports (en/LTR)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(2) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(3) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1

### heading-order (moderate) on Reports (en/LTR)

Heading levels should only increase by one

- `h3`: Fix any of the following:   Heading order invalid

### label-content-name-mismatch (serious) on Reports (en/LTR)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.text-2xs`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### button-name (critical) on Settings (en/LTR)

Buttons must have discernible text

- `div[data-field-label="Language"] > .ps-3.pe-2\.5.focus-visible\:border-\[var\(--accent\)\]`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `div[data-field-label="Default Timezone"] > .ps-3.pe-2\.5.focus-visible\:border-\[var\(--accent\)\]`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `div[data-field-label="Rows Per Page"] > .ps-3.pe-2\.5.focus-visible\:border-\[var\(--accent\)\]`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"

### color-contrast (serious) on Settings (en/LTR)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(2) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(3) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.87 (foreground color: #5d5952, background color: #0a0805, font size: 7.5pt (10px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Settings (en/LTR)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.h-8`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.hover\:border-\[color-mix\(in_oklab\,var\(--ring\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### aria-progressbar-name (serious) on Dashboard (light)

ARIA progressbar nodes must have an accessible name

- `.space-y-1\.5:nth-child(1) > .h-2.overflow-hidden[role="progressbar"]`: Fix any of the following:   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute
- `.space-y-1\.5:nth-child(2) > .h-2.overflow-hidden[role="progressbar"]`: Fix any of the following:   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute
- `.space-y-1\.5:nth-child(3) > .h-2.overflow-hidden[role="progressbar"]`: Fix any of the following:   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute

### color-contrast (serious) on Dashboard (light)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-brand-tile`: Fix any of the following:   Element has insufficient color contrast of 3.27 (foreground color: #fffdfa, background color: #00a257, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.56 (foreground color: #9f998b, background color: #f8f3e6, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.text-\[var\(--info\)\].mt-0\.5.font-semibold`: Fix any of the following:   Element has insufficient color contrast of 3.03 (foreground color: #009fca, background color: #fffdf8, font size: 11.3pt (15px), font weight: normal). Expected contrast ratio of 4.5:1
- `.mt-0\.5.text-\[var\(--accent\)\].font-semibold`: Fix any of the following:   Element has insufficient color contrast of 3.27 (foreground color: #00a257, background color: #fffdf8, font size: 11.3pt (15px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Dashboard (light)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.px-2\.5`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Companies (table) (light)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-brand-tile`: Fix any of the following:   Element has insufficient color contrast of 3.27 (foreground color: #fffdfa, background color: #00a257, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.56 (foreground color: #9f998b, background color: #f8f3e6, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Companies (table) (light)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `button[aria-label="التبديل إلى الإنجليزية"]`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### button-name (critical) on Company detail (light)

Buttons must have discernible text

- `.bg-\[var\(--error-muted\)\]`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"

### color-contrast (serious) on Company detail (light)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-brand-tile`: Fix any of the following:   Element has insufficient color contrast of 3.27 (foreground color: #fffdfa, background color: #00a257, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.56 (foreground color: #9f998b, background color: #f8f3e6, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.text-\[var\(--accent\)\].font-medium`: Fix any of the following:   Element has insufficient color contrast of 3.11 (foreground color: #00a257, background color: #fcf7ec, font size: 9.8pt (13px), font weight: normal). Expected contrast ratio of 4.5:1
- `.hover\:underline.text-\[var\(--accent\)\].gap-1\.5 > span`: Fix any of the following:   Element has insufficient color contrast of 3.27 (foreground color: #00a257, background color: #fffdf8, font size: 11.3pt (15px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Company detail (light)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.h-8`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.text-start`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Contacts (light)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-brand-tile`: Fix any of the following:   Element has insufficient color contrast of 3.27 (foreground color: #fffdfa, background color: #00a257, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.56 (foreground color: #9f998b, background color: #f8f3e6, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.hover\:bg-\[var\(--surface-muted\)\]\/70:nth-child(1) > .font-medium > .max-w-40.hover\:text-\[var\(--accent\)\].text-start > .ms-1\.5.font-normal.text-2xs`: Fix any of the following:   Element has insufficient color contrast of 3.27 (foreground color: #00a257, background color: #fffdf8, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
- `.hover\:bg-\[var\(--surface-muted\)\]\/70:nth-child(2) > .font-medium > .max-w-40.hover\:text-\[var\(--accent\)\].text-start > .ms-1\.5.font-normal.text-2xs`: Fix any of the following:   Element has insufficient color contrast of 3.27 (foreground color: #00a257, background color: #fffdf8, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Contacts (light)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `button[aria-label="التبديل إلى الإنجليزية"]`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### button-name (critical) on Opportunities (board) (light)

Buttons must have discernible text

- `.flex-col.transition-colors.crm-kanban-lane:nth-child(2) > .p-2\.5.space-y-2.flex-1 > .group.p-3.cursor-grab > .h-8.ps-3.pe-2\.5`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `.flex-col.transition-colors.crm-kanban-lane:nth-child(3) > .p-2\.5.space-y-2.flex-1 > .group.p-3.cursor-grab:nth-child(1) > .h-8.ps-3.pe-2\.5`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `.flex-col.transition-colors.crm-kanban-lane:nth-child(3) > .p-2\.5.space-y-2.flex-1 > .group.p-3.cursor-grab:nth-child(2) > .h-8.ps-3.pe-2\.5`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `.flex-col.transition-colors.crm-kanban-lane:nth-child(3) > .p-2\.5.space-y-2.flex-1 > .group.p-3.cursor-grab:nth-child(3) > .h-8.ps-3.pe-2\.5`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"

### color-contrast (serious) on Opportunities (board) (light)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-brand-tile`: Fix any of the following:   Element has insufficient color contrast of 3.27 (foreground color: #fffdfa, background color: #00a257, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.56 (foreground color: #9f998b, background color: #f8f3e6, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.snap-start.crm-kanban-lane.rounded-lg:nth-child(2) > .mt-0\.5.text-\[var\(--accent\)\].tabular-nums`: Fix any of the following:   Element has insufficient color contrast of 3.27 (foreground color: #00a257, background color: #fffdf8, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1
- `.snap-start.crm-kanban-lane.rounded-lg:nth-child(3) > .mt-0\.5.text-\[var\(--accent\)\].tabular-nums`: Fix any of the following:   Element has insufficient color contrast of 3.27 (foreground color: #00a257, background color: #fffdf8, font size: 9.0pt (12px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Opportunities (board) (light)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.px-2\.5`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Follow-ups (light)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-brand-tile`: Fix any of the following:   Element has insufficient color contrast of 3.27 (foreground color: #fffdfa, background color: #00a257, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.56 (foreground color: #9f998b, background color: #f8f3e6, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### heading-order (moderate) on Follow-ups (light)

Heading levels should only increase by one

- `h3`: Fix any of the following:   Heading order invalid

### label-content-name-mismatch (serious) on Follow-ups (light)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.text-2xs`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### color-contrast (serious) on Imports (light)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-brand-tile`: Fix any of the following:   Element has insufficient color contrast of 3.27 (foreground color: #fffdfa, background color: #00a257, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.56 (foreground color: #9f998b, background color: #f8f3e6, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Imports (light)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.h-8`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### nested-interactive (serious) on Imports (light)

Interactive controls must not be nested

- `.border-dashed`: Fix any of the following:   Element has focusable descendants. Move them outside of the element, or remove them.

### color-contrast (serious) on Reports (light)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-brand-tile`: Fix any of the following:   Element has insufficient color contrast of 3.27 (foreground color: #fffdfa, background color: #00a257, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.56 (foreground color: #9f998b, background color: #f8f3e6, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1

### heading-order (moderate) on Reports (light)

Heading levels should only increase by one

- `h3`: Fix any of the following:   Heading order invalid

### label-content-name-mismatch (serious) on Reports (light)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.text-2xs`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.bg-\[color-mix\(in_oklab\,var\(--muted\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### button-name (critical) on Settings (light)

Buttons must have discernible text

- `div[data-field-label="اللغة"] > .ps-3.pe-2\.5.focus-visible\:border-\[var\(--accent\)\]`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `div[data-field-label="المنطقة الزمنية"] > .ps-3.pe-2\.5.focus-visible\:border-\[var\(--accent\)\]`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"
- `div[data-field-label="عدد السجلات في الصفحة"] > .ps-3.pe-2\.5.focus-visible\:border-\[var\(--accent\)\]`: Fix any of the following:   Element does not have inner text that is visible to screen readers   aria-label attribute does not exist or is empty   aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty   Element has no title attribute   Element does not have an implicit (wrapped) <label>   Element does not have an explicit <label>   Element's default semantics were not overridden with role="none" or role="presentation"

### color-contrast (serious) on Settings (light)

Elements must meet minimum color contrast ratio thresholds

- `.crm-shell-brand-tile`: Fix any of the following:   Element has insufficient color contrast of 3.27 (foreground color: #fffdfa, background color: #00a257, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.crm-shell-nav-group:nth-child(1) > .crm-shell-nav-title`: Fix any of the following:   Element has insufficient color contrast of 2.56 (foreground color: #9f998b, background color: #f8f3e6, font size: 8.3pt (11px), font weight: normal). Expected contrast ratio of 4.5:1
- `.bg-\[color-mix\(in_oklab\,var\(--primary\)_10\%\,transparent\)\] > .text-sm.truncate.font-medium`: Fix any of the following:   Element has insufficient color contrast of 2.69 (foreground color: #00a257, background color: #dfebd8, font size: 11.3pt (15px), font weight: normal). Expected contrast ratio of 4.5:1

### label-content-name-mismatch (serious) on Settings (light)

Elements must have their visible text as part of their accessible name

- `.crm-shell-brand`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.h-8`: Fix any of the following:   Text inside the element is not included in the accessible name
- `.hover\:border-\[color-mix\(in_oklab\,var\(--ring\)_40\%\,transparent\)\]`: Fix any of the following:   Text inside the element is not included in the accessible name

### landmark-one-main (moderate) on Login

Document should have one main landmark

- `html`: Fix all of the following:   Document does not have a main landmark

### region (moderate) on Login

All page content should be contained by landmarks

- `.gap-2\.5.items-center.flex`: Fix any of the following:   Some page content is not contained by landmarks
- `.gap-2.text-xs.items-center > span`: Fix any of the following:   Some page content is not contained by landmarks
- `h1`: Fix any of the following:   Some page content is not contained by landmarks
- `p`: Fix any of the following:   Some page content is not contained by landmarks

## Dialogs

- {"opener":"إضافة سريعة","opened":true,"focusMovedIn":true,"trapHolds":true,"escapeReturns":true,"notes":[]}
- {"opener":"إضافة شركة","opened":true,"focusMovedIn":true,"trapHolds":true,"escapeReturns":true,"notes":[]}

## Kanban without a drag

{
  "cards": 0,
  "withAdvanceAction": 9,
  "reachable": true,
  "notes": [],
  "advanceNames": [
    "المرحلة",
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