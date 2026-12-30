---
name: frontend-design-deslop
description: Refine Aqar CRM interfaces with intentional hierarchy, compact layouts and distinctive, usable visual craft. Use for new or materially changed screens and when removing generic or repetitive UI patterns.
---

# Frontend design deslop

Use this skill for visual craft and interaction decisions. Preserve the current product identity, content and behavior unless the user requests a redesign.

## Establish context

1. Read the relevant screen and `docs/agents/ui-skill-routing.md`. Identify the user, primary action, workflow, density and the existing visual language.
2. Treat `packages/design-tokens` as the source of visual values and `packages/ui` as the source of shared primitives. Reuse existing app styles and patterns. Never introduce a second token layer, a standalone `DESIGN.md`, or a new font or palette just to satisfy a generic checklist.
3. Use the brief and existing system to choose a clear hierarchy. Ask only when an unresolved decision materially changes the requested design.

## Apply the craft

- Group related controls with consistent spacing. Keep operational grids compact at each breakpoint, with readable labels and useful content widths. Avoid empty columns and repeated decorative cards.
- Rank actions by importance. Show loading, empty, error, disabled, focus and selected states. Keep form input on failure and use the shared primitives.
- Check Arabic RTL and English LTR, keyboard navigation, contrast, reduced motion and narrow layouts. Keep identifiers and numbers readable in both directions.
- Verify changes in the rendered screen when available. Compare the result with the requested workflow and actual data. Treat automated findings as leads and fix confirmed issues.

## References

Use [layout](references/layout.md), [components](references/components.md), [accessibility](references/accessibility.md) and [slop checklist](references/slop-checklist.md) as relevant. Their general recommendations defer to Aqar tokens, the user brief and accessibility requirements. The [upstream guide](UPSTREAM.md) and [MIT license](LICENSE) preserve the source at the revision in [SOURCE.txt](SOURCE.txt).
