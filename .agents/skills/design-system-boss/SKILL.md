---
name: design-system-boss
description: Route a whole-product design-system consistency task through Aqar’s existing tokens, primitives and focused UI skills.
---

# Design system coordination

## Activate

Use for a broad consistency question across apps. For one screen use frontend-design or interaction-audit. For a shared API change use design-system-evolution.

## Work in order

1. Read packages/design-tokens/tokens.css, packages/ui/package.json, the relevant UI module and the closest feature consumers. Inspect the actual app shell and style guard before proposing changes.
2. Sample distinct consumers across apps. Record the task, affected routes, repeated workarounds and intentional differences. Keep one owner for each token and primitive.
3. Reuse existing exports first. Route shared API decisions to design-system-evolution, dashboard hierarchy to dashboard-design and recurring tasks to design-for-repetition. Load only the relevant skills.
4. Apply the smallest supported change. Use semantic tokens, logical properties and the existing shell. Preserve Arabic RTL, English LTR, light/dark themes and business states.
5. Run the relevant style, type and UI tests. When a browser is available, check representative widths, both directions and keyboard focus. Report the exact checks and gaps.

This project adaptation does not create a second design system or run external setup. Record unresolved work in the existing backlog.

Source inspiration https://www.ui-skills.com/skills/arla6ka/design-system-boss. Project-specific guidance.
