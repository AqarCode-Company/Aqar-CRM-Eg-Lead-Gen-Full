# Workspace spacing

Use the shared scale in `src/index.css`: 4 pixels within a label/value pair, 8 between dense rows, 12 between adjacent controls or columns, 16 inside a regular card, and 24 between page sections. Reserve 32 for larger separations, not arbitrary gaps inside a form. Use logical start/end so the layout follows Arabic and English.

- `crm-page-stack` lays out sections. Use `crm-page-header` when the title shares a row with actions.
- `crm-panel` sets regular card insets and section gaps. Leave flush tables, media and intentional exceptions out of this class.
- `crm-grid-2`, `crm-grid-3`, `crm-grid-4`, and `crm-grid-6` share equal-width tracks and a 12px gap. Choose the component that fits the content, not one based on how many items happen to be loaded.
- `crm-form-rows` gives direct `FormField` children the same label and control widths. Phone widths stack the labels. `crm-control-compact` handles short numeric values. Long single inputs can stay stacked to use the whole row.
- `crm-fact-list` and `crm-fact-row` keep labels and values together. In a row, put the label first, then the value.
- `crm-uniform-table` gives two-line rows a consistent rhythm. Use `crm-cell-line` where long values could stretch a row, and preserve the unabridged text in the existing details surface. Put a wide table or tab strip in its own horizontal scroller; the workspace shell scrolls vertically only.

Check desktop and phone widths with the longest labels, an error row, and the last scrollable control. Keep the fixed launcher out of the content's resting position by using the shell's reserved bottom clearance, not a one-off screen margin.
