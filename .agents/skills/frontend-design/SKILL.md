---
name: frontend-design
description: Plan or substantially reshape a user-facing workflow, page, or component with an explicit product and visual direction.
---
# Frontend Design
Start from the real CRM task, audience, and current design system. Before coding set a concise direction for hierarchy, layout, typography, color, interaction, responsive behavior, and Arabic/English differences. Design loading, empty, error, success, validation, disabled, focus, and narrow-screen states. Keep data-heavy CRM screens readable. Avoid decorative defaults and invented property/market claims. When a browser is available inspect desktop/mobile, keyboard focus, contrast, reduced motion, RTL and LTR; only claim checks actually performed.

## App shell and shared design surface

- A journey that becomes its own app keeps one shell: one navigation model, one token set, one component library. Read `packages/design-tokens` and the shared UI package once they exist and take values from there; a per-app copy of a token, a button or a table is the duplication #200 forbids.
- Decide the layout at the shell level, not per page: what is persistent (header, nav, workspace switcher), what streams, and where an error boundary belongs. In an App Router app that is `layout.tsx` plus `loading.tsx`, `error.tsx` and `not-found.tsx` per segment.
- Keep Arabic first. Arabic RTL is the default reading direction and English LTR is supported, so a layout is designed in RTL and then verified in LTR, not the reverse.
- Design the states a streamed page actually produces: a skeleton that matches final dimensions, a partial page when one section fails while others load, and an empty state that names the next action. A full-page spinner is a state, not a plan.
- Per-app differences belong to the app's information architecture, not to its visual language. Two apps may show different information; they may not look like two products.
