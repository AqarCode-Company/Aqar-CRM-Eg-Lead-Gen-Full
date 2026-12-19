---
name: react-best-practices
description: Implement or review React components, client state, rendering, and bundle performance in this Vite application.
---
# React Best Practices
Apply React 19 guidance for this client-rendered Vite app; do not import Next.js/server-component patterns. Keep state minimal and derive computed values. Use effects for external synchronization, not ordinary data flow. Reuse design-system components, stable keys, controlled inputs, semantic HTML, and explicit loading/errors. Parallelize independent requests; lazy-load genuinely heavy features. Measure before memoizing or micro-optimizing. Check RTL/LTR, keyboard use and narrow layouts.

## Type placement and UI contracts
- Keep component-specific props colocated with the component, in a same-folder type module or beside it when small. Do not put UI-only props in src/types.
- Separate form state, validation state, API payloads/DTOs, and domain entities when their fields or lifecycles differ; map explicitly at the UI/API boundary.
- Keep feature-local types in their owning feature. Share types only after verifying use across independent features. Inspect imports, exports, ownership, and cycles before moving types.
- Derive repeated literal unions from one canonical as const object; prefer this over new TypeScript enums when runtime values are needed.
- Keep each feature index.ts as its narrow supported public API; do not create a giant cross-feature barrel. Keep utilities outside type modules, and remove temporary compatibility re-exports after consumers migrate.
- Preserve the project's RTL/LTR, localization, responsive, and performance patterns; follow existing conventions.
