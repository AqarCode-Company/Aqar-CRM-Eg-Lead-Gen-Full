---
name: frontend-design
description: Plan or substantially reshape a user-facing workflow, page, or component with an explicit product and visual direction, inside this repository's token and primitive system.
---
# Frontend Design

## Purpose and scope

Owns the visual and interaction direction of a screen: hierarchy, layout, density, states and how it behaves in both directions and at every width. It does not own the words (`arabic-ux-content`), the accessibility review (`web-design-guidelines`), or the journey the screen serves (`frontend-product-flow-architect`).

## When to activate

- Designing a new screen, panel, dialog or empty state.
- Substantially reshaping an existing one.
- A screen is hard to read, dense, or ambiguous at a glance.
- Adding a component that the design system does not yet have.

## Current state

The design system is enforced, not suggested.

- `packages/design-tokens/tokens.css` holds every literal value: colour, spacing, radius, type scale, shadow. `packages/ui/src/styles/primitives.css` builds every layout from those names. A screen composes the primitives from `src/components/ui` and writes no styling of its own.
- `scripts/check-style-layer.mjs` enforces that, with `style-layer-baseline.json` recording the current exceptions; it runs in `pnpm build` and as `pnpm check:style`. A new literal in a screen fails it.
- The shell is `src/components/layout/AppShell.tsx`; the routes are registered in `src/App.tsx`.
- Arabic is the default document (`lang="ar" dir="rtl"`), with the Arabic semibold face preloaded for the shared page title.

## Required investigation

1. Read `tokens.css` and `primitives.css` before designing: the answer is usually an existing name.
2. Read `src/components/ui` for a component that already does this; extending one preserves its responsibility, duplicating it splits the system.
3. Read `AppShell` and the feature folder that owns the closest screen, so the new screen inherits the shell rather than inventing one.
4. Read the style-layer baseline: if the screen you are changing is an exception, that is why it looks different.
5. Check the guard suite for what it already asserts about this area's rendering.

## Engineering principles

- **Start from the real CRM task, audience and current design system.** A screen is dense because the work is dense, not because density looks serious.
- **Hierarchy before decoration.** One primary action, one primary number, one place to look first.
- **The system is the style.** A new literal is a change to `tokens.css` with a name, not a value in a component.
- **Design the states, not the happy path.** Loading, empty, error, success, validation, disabled, focus and narrow screen are the screen.
- **Arabic first.** The layout is designed in RTL and then verified in LTR, not the reverse.
- **Avoid decorative defaults and invented property or market claims.** No placeholder chart, no fictional metric, no market number that came from nowhere.

## Implementation guidelines

**Direction and layout.** Set the direction at the shell, use logical properties in primitives, and mirror only what must mirror (chevrons, progress, back arrows). A table, a form and a chart each need their own RTL check.

**States.** Loading is a skeleton with the final dimensions, not a spinner over an empty box. Empty names the next action. Error says what failed and what to do. Disabled explains why. Focus is visible on every interactive element.

**Density.** A CRM table earns its row height from what a person reads at a glance: the name, the stage, the amount, the next date. Everything else is a detail view, a drawer or a column the user adds.

**Composition.** Choose the container from the task: a page for a long-lived objective, a drawer to keep the list in view, a dialog for a destructive or high-impact confirmation, a section for context. `frontend-product-flow-architect` owns the criteria.

**New components.** Add the primitive first, with its states and its RTL behaviour, then the screen. A component that exists only inside one screen is a screen detail, not a system component.

**Verification.** When a browser is available, inspect desktop and mobile, keyboard focus, contrast, reduced motion, RTL and LTR; only claim checks actually performed.

## App shell and shared design surface

- A journey that becomes its own app keeps one shell: one navigation model, one token set, one component library. Read `packages/design-tokens` and the shared UI package once they exist and take values from there; a per-app copy of a token, a button or a table is the duplication #200 forbids.
- Decide the layout at the shell level, not per page: what is persistent (header, nav, workspace switcher), what streams, and where an error boundary belongs. In an App Router app that is `layout.tsx` plus `loading.tsx`, `error.tsx` and `not-found.tsx` per segment.
- Keep Arabic first. Arabic RTL is the default reading direction and English LTR is supported, so a layout is designed in RTL and then verified in LTR, not the reverse.
- Design the states a streamed page actually produces: a skeleton that matches final dimensions, a partial page when one section fails while others load, and an empty state that names the next action. A full-page spinner is a state, not a plan.
- Per-app differences belong to the app's information architecture, not to its visual language. Two apps may show different information; they may not look like two products.

## Anti-patterns

- A styling literal in a screen, which the style-layer guard will fail.
- A second button, table or dialog that duplicates one in `src/components/ui`.
- A spinner where a skeleton belongs.
- An empty state that says "no data".
- Designing in LTR and mirroring at the end.
- A chart with invented data in a design proposal.
- A hover-only affordance with no keyboard or touch path.
- Claiming a browser check that was not run.

## Security considerations

- A screen must not reveal a value the caller may not see; hiding it in the UI is not the control (`tenant-boundaries`).
- Destructive and high-impact actions need an explicit confirmation whose wording says what will happen.
- A design proposal that shows real customer data is a data-handling decision; use synthetic content.
- Do not design around a permission the product does not enforce; the check belongs on the server first.

## Testing and validation

- `pnpm check:style` after any layout or token change; a new literal fails until it is a named token.
- `pnpm audit:a11y` for the browser pass on the covered routes, with the visible failure reason recorded.
- The unit suite, because the guard file asserts the shell's rendering behaviour and the Arabic font preload.
- A visual check at desktop and mobile width in both directions, described in the report: what was inspected, what looked wrong, what changed.

## Definition of done

- Every value comes from a token, every layout from a primitive, and the style guard passes.
- All states are designed: loading, empty, error, success, validation, disabled, focus, narrow.
- Both directions were checked, Arabic first, and the report says what was inspected.
- No invented data, no decorative default, no second copy of an existing component.
- Accessibility behaviour is preserved or handed to `web-design-guidelines` for review.

## Related skills

`arabic-ux-content` for the copy and direction rules, `web-design-guidelines` for the accessibility review, `frontend-product-flow-architect` for the journey, `react-best-practices` for the implementation, `performance-and-seo` for what the page costs.
