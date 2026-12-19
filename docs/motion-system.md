# AqarCode CRM Motion System

## Status

The motion system is being delivered in controlled phases. This document distinguishes existing implementation from planned integrations; a documented pattern is not considered implemented until integrated and verified.

## Repository audit — confirmed source evidence

- `package.json` already includes `motion@^15.0.3`; use `motion/react`. No second animation library is needed.
- `src/lib/motion.ts` is the existing shared motion foundation. It already defines easing, durations, entrance variants, lane transitions, hover shadow variants, and `useMotionPrefs()` (reduced-motion plus fine-pointer hover capability). Extend this module rather than creating a parallel token/preset system.
- `src/components/ui/Primitives.tsx` already imports Motion and the shared `DURATION`/`EASE_OUT` tokens; it also uses `useReducedMotion`.
- `src/components/ui/Tooltip.tsx` already uses `AnimatePresence`, Motion, shared timing, and reduced-motion-aware tooltip entrance/exit.
- `Dialog` in `src/components/ui/Primitives.tsx` now uses `AnimatePresence` for a restrained overlay/panel exit. Its focus trap and body scroll lock remain active until the exit completes, then focus is restored by the existing `useFocusTrap` contract.
- Shared `DropdownMenuContent` and custom `Select` portals now animate entry/exit using the existing `DURATION.ui`/`EASE_OUT` tokens. Both preserve their `menu`/`listbox` semantics, existing keyboard handlers and RTL-aware positioning; entrance motion is enabled only after the reduced-motion preference resolves to `false`.
- `src/components/layout/AppShell.tsx` already has responsive navigation, Escape handling for the mobile menu, focus trapping, CSS transition feedback on navigation, and a route-close behavior. Any animation integration must preserve these behaviors.
- `src/features/opportunities/KanbanBoard.tsx` already uses the canonical `useMotionPrefs()`, shared entrance/lane/shadow variants, hover/tap feedback, and lane-collapse animation. `OpportunitiesView` persists stage changes through `transitionOpportunityStage`; preserve server-confirmed state and do not add a second drag animation layer.
- `src/App.tsx` lazy-loads route screens and synchronizes navigation with browser history/popstate. It now wraps both public and authenticated application trees in `MotionConfig reducedMotion="user"`; do not replace route loading/history behavior with an app-wide animation remount.
- Dashboard metrics load asynchronously and include financial/business values. KPI values remain exact and are not count-up animated. The lazy-loaded `RevenueBreakdownChart` now animates its four Recharts bars for 500ms only on the first presentation of non-empty real data; it disables that animation when reduced motion is requested and does not replay when switching between stage/sector views.
- `ToastContext` currently renders a live region with dismissible toast items; animate presence without delaying announcements or making the live region noisy.
- Existing open PRs affect layout, UI primitives, tables, company/competitor views, accessibility and SEO. This branch is based on `main`; do not blindly merge or rebase unrelated PRs.

## Principles

- Motion communicates hierarchy, continuity, feedback, and state; it is not decoration.
- Prefer opacity and transform. Avoid animating layout dimensions and expensive visual effects.
- Keep business logic, API calls, and server-confirmed state independent from animation.
- Do not wrap every element or the entire application tree in motion components.
- Preserve lazy-loaded route chunks, keyboard behavior, focus, scroll behavior, and responsive layouts.
- Use CSS for simple hover, focus, and color transitions. Use Motion for coordinated enter/exit, layout, and complex interactions.

## Shared tokens and existing presets

The canonical source is `src/lib/motion.ts`. Current values include:

| Existing token | Duration |
| --- | ---: |
| `DURATION.press` | 120ms |
| `DURATION.tooltip` | 140ms |
| `DURATION.ui` | 180ms |
| `DURATION.route` | 200ms |
| `DURATION.surface` | 260ms |
| `DURATION.lane` | 240ms |
| `DURATION.entrance` | 320ms |
| `DURATION.data` | 500ms |

Existing exports include `EASE_OUT`, `EASE_IN_OUT`, `enterFrom`, `enterFromReduced`, `laneBody`, `shadowLayer`, and `useMotionPrefs()`. Keep this as the single source of truth. When extending it, reconcile timings instead of adding duplicate constants. The target ranges are micro 100–140ms, small 140–180ms, standard 180–240ms, large surface 220–300ms, entrance 280–350ms, and data visualization 400–650ms.

## Component guidance and target coverage

- Routes: implemented a 200ms fade and 6px vertical entrance on the route boundary, keyed by route plus selected company/competitor detail and website-pricing subroute. It does not introduce exit delays, preserves the existing lazy chunks and browser history/popstate handlers, and only enables movement after the reduced-motion preference explicitly resolves to allow it.
- Dashboard: KPI cards use a 320ms restrained entrance; values remain exact (no count-up). Revenue bars use a 500ms first-data reveal only, with reduced-motion support and no replay when switching chart modes. Never show misleading intermediate business values.
- Sidebar/drawers: the existing mobile navigation remains a CSS-driven directional drawer with RTL-aware translate utilities, a 260ms surface-token transform, a focus trap, Escape handling and close-on-navigation. Keep it CSS-driven rather than adding a second Motion layer; browser verification remains pending.
- Cards/lists: restrained entrance and at most 1–2px hover lift. Stagger short lists only.
- Tables: CSS hover/selection feedback; do not animate every row/cell or table height.
- Dialogs: 180–240ms; dropdowns 140–180ms. The shared `Dialog`, `DropdownMenuContent`, and custom `Select` now animate entry/exit on the shared UI curve. Dialog focus trapping and body scroll lock remain active during exit; dropdown/select preserve their menu/listbox semantics, keyboard handlers and RTL positioning. Keep Escape, nested surface safety, and focus restoration intact.
- Kanban: animate drag affordance and drop targets only; server-confirmed stage changes remain authoritative; preserve keyboard stage changes.
- Charts: preserve exact values, axes, and comparisons. Avoid gratuitous replay on filter changes.
- Assistant widget: new conversation turns use a 180ms fade/6px entrance only after reduced-motion preference readiness; existing turns do not replay on widget re-open (`AnimatePresence initial={false}`). Proposal approval remains explicit and server-confirmed; no simulated typing/progress is introduced.
- Forms/toasts: validation and critical feedback remain immediately available. Toast live announcements are kept in the existing polite live region and are not delayed or repeated by entrance effects.
- Do not add per-row or per-cell Motion to Companies, Contacts, Imports, Competitors, Reports, Activities, Campaigns, Channels, Matching, Social or Websites data surfaces. These are dense operational views; the shared controls already provide immediate CSS hover/focus feedback, while table scrolling, selection, validation and server-confirmed updates must remain uninterrupted.

## Feature audit decisions

The route-level source review found three distinct interaction classes:

- **Motion-worthy lifecycle:** route content, shared dialogs/menus, toast presence, dashboard KPI/revenue presentation, Kanban lanes/cards, and newly appended assistant turns. These use the canonical Motion engine and are gated by the user's resolved preference.
- **CSS-owned micro-feedback:** buttons, inputs, table-row hover, status controls, sidebar width/translation, and other simple colour/border/opacity changes. Keep these in shared CSS/Primitives; wrapping each control in Motion would add render cost without improving comprehension.
- **No additional animation:** high-density tables, import progress, CRM forms, approval controls, and business-state transitions. Keep validation immediate, progress truthful, and server-confirmed mutations authoritative. Do not animate every row/cell or delay an action behind a transition.

This is an intentional coverage decision, not a claim that every feature needs a bespoke animation. Re-audit a specific screen only when its interaction has a clear state-transition problem that CSS feedback cannot express.

## Accessibility and reduced motion

- `src/App.tsx` configures Motion with `reducedMotion="user"`, honoring the user's OS preference for Motion components.
- Shared motion hooks, dialogs and toasts fail closed while `useReducedMotion()` is unresolved: decorative translation/scale remains disabled until the browser explicitly resolves that full motion is allowed. Dropdowns and Select already use the same readiness rule.
- Components using custom movement should also use `useMotionPrefs()` or Motion's `useReducedMotion()` when they need to alter variants explicitly.
- Reduced motion removes decorative translation/scaling and looping movement while preserving functionality and clear state feedback. Shared skeleton placeholders and button loading spinners use Tailwind's `motion-safe` variants, and the shared progress fill disables its transition under `motion-reduce`; loading state remains visible without decorative motion.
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
- Keep motion presets centralized in `src/lib/motion.ts`; do not duplicate durations/easing in feature CSS or a second token module.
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
- [ ] Dialog/drawer lifecycle (shared Dialog exit is implemented; runtime verification remains pending)
- [ ] Dropdown and Select entrance/exit lifecycle (implementation and source guard are in place; runtime keyboard/focus verification remains pending)
- [ ] Mobile and desktop widths
- [ ] Console/runtime errors and layout shifts
