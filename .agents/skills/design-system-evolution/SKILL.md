---
name: design-system-evolution
description: Decide whether to reuse, extend or add an Aqar shared UI primitive using real consumers and a migration plan.
---

# Design system evolution

## Activate

Use when a real consumer cannot express a valid interaction with an existing shared component, or multiple consumers repeat the same workaround.

## Decide and verify

1. Inspect the exported component, tokens, tests and contrasting consumers. Separate shared behavior from screen-specific composition.
2. Prefer reuse or composition. Add a variant only for a documented recurring meaning. Change a public API only with an explicit compatibility and consumer migration plan.
3. Put reusable primitives in packages/ui and named values in packages/design-tokens. Keep one-screen details with the feature.
4. Test existing and new states, RTL/LTR, themes and focus as applicable. Run the style guard and relevant component tests. Record the decision and untested cases.

Source inspiration https://www.ui-skills.com/skills/kemiljk/design-system-evolution. Project-specific guidance.
