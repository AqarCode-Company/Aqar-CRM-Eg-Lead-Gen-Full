# AqarCode CRM Motion System

## Status

This document defines the shared motion contract. Implementation is being delivered in controlled phases; a documented pattern is not considered implemented until it is integrated into the relevant UI and verified.

## Principles

- Motion communicates hierarchy, continuity, feedback, and state; it is not decoration.
- Prefer opacity and transform. Avoid animating layout dimensions and expensive visual effects.
- Keep business logic, API calls, and server-confirmed state independent from animation.
- Do not wrap every element or the entire application tree in motion components.
- Preserve lazy-loaded route chunks, keyboard behavior, focus, scroll behavior, and responsive layouts.
- Use CSS for simple hover, focus, and color transitions. Use Motion for coordinated enter/exit, layout, and complex interactions.

## Shared tokens

Import from `src/motion` rather than inventing local durations/easing.

| Token | Duration |
| --- | ---: |
| Micro | 120ms |
| Small | 160ms |
| Standard | 200ms |
| Dialog | 220ms |
| Surface | 260ms |
| Entrance | 320ms |
| Data | 550ms |

The shared easing curves are `enter`, `standard`, and `reversible`. Page entrances use a restrained 6px vertical offset; subtle surfaces use 2px.

## Reusable presets

- `pageEntrance`: restrained page-level opacity/vertical entrance and exit.
- `subtleEntrance`: small surface entrance.
- `dialogTransition`, `drawerTransition`, `dropdownTransition`: consistent surface timings.
- `createStaggerTransition`: short lists only; never apply to long tables.

Use `motion/react` from the existing `motion` dependency. Do not add a second animation package.

## Component guidance

- Routes: 180–220ms fade and approximately 6px vertical offset. Preserve history/back-forward behavior and avoid unnecessary remounts.
- Dashboard: cards 280–350ms; KPI count-up 450–650ms once when initial data is presented; charts 400–600ms when data is ready. Never replay on unrelated state changes or show misleading intermediate business values.
- Sidebar/drawers: 220–280ms with direction-aware RTL/LTR behavior.
- Cards/lists: restrained entrance and at most 1–2px hover lift. Stagger short lists only.
- Tables: CSS hover/selection feedback; do not animate every row/cell or table height.
- Dialogs: 180–240ms; dropdowns 140–180ms. Keep focus trap, Escape, scroll lock, nested surface safety, and focus restoration intact.
- Kanban: animate drag affordance and drop targets only; server-confirmed stage changes remain authoritative.
- Charts: preserve exact values, axes, and comparisons. Avoid gratuitous replay on filter changes.
- Forms/toasts: validation and critical feedback must remain immediately available.
- Assistant: show only truthful loading/tool/response states; never simulate progress or success.

## Accessibility and reduced motion

- Respect `prefers-reduced-motion` and Motion's user reduced-motion setting wherever Motion is integrated.
- Reduced motion removes decorative translation/scaling and looping movement while preserving functionality and clear state feedback.
- Never convey essential information through animation alone.
- Preserve visible keyboard focus and avoid transitions that block pointer or keyboard input.
- Do not add infinite animation unless it represents an active, meaningful state.

## RTL, localization, and responsive behavior

- Support both `dir="rtl"` and `dir="ltr"`.
- Use logical CSS properties and direction-aware movement; do not hardcode left/right assumptions for drawers or navigation.
- Verify Arabic and English separately at 320, 375, 768, 1024, 1440, and 1920px.
- Preserve browser zoom, touch interactions, and horizontal table scrolling.

## Performance and contributor rules

- Prefer transform/opacity over layout-affecting properties.
- Avoid layout thrashing, excessive simultaneous animations, unnecessary wrappers/re-renders, and heavy initial-bundle imports.
- Preserve lazy-loaded route chunks.
- Keep motion presets centralized; do not duplicate durations/easing in feature CSS.
- Do not alter business logic, API contracts, authentication, database contracts, or route semantics to add animation.
- Add interaction tests or accessibility checks when changing dialogs, navigation, or keyboard-driven workflows.
- Report checks that could not run with the exact blocker. Never claim unexecuted checks passed.

## Verification checklist

- [ ] Typecheck and server typecheck
- [ ] Unit tests
- [ ] Style guard and lint
- [ ] Production build and asset verification
- [ ] Reduced-motion behavior
- [ ] Arabic RTL and English LTR
- [ ] Keyboard navigation and focus restoration
- [ ] Dialog/drawer lifecycle
- [ ] Mobile and desktop widths
- [ ] Console/runtime errors and layout shifts
