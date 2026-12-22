Stacked on #230 (Market Research, P3), which is stacked on #228, itself stacked on #210. Retarget to `main` in sequence as each parent merges. Phase P4 of #201: Solution Studio and Commercial Hub.

## What this slice does

- **Host wiring in `apps/commercial-hub`**: the same provider contract as the other Next apps (Firebase session from `NEXT_PUBLIC_FIREBASE_*`, token-backed `@aqar/api-client`, `I18nProvider`, `ToastProvider`), plus the app's own Vitest harness.
- **`/websites`**: the website kit, quote builder, presets, prompt examples and printable proposal sheet, ported from the legacy `features/websites` module with the pricing logic unchanged. The kit data (`kit.export.json`) ships with the app.
- **`/websites/pricing`**: plan and add-on editors behind the existing admin actions (`website-pricing-access`, `website-pricing-admin`, `website-pricing-history`, `website-pricing-save`, and the add-on equivalents), preserving the denied, unavailable and version-conflict states.
- **Solution Studio stays an empty boundary** per the roadmap: no invented features, no placeholder product.

## Parity evidence

- Commercial Hub app tests: 25/25 across 5 files (presets, pricing, proposal, prompt examples, kit data).
- Root `tsc --noEmit` exits 0; `next build` lists `/websites` and `/websites/pricing`.
- Five strict-mode indexed-access guards were added where the app tsconfig (`noUncheckedIndexedAccess`) is stricter than the legacy one; behavior is unchanged.
- The legacy Vite routes remain the serving owner until cutover.

## Verification

- Exact-head CI via `workflow_dispatch` on this branch (the PR triggers CI only on `main`-based PRs).
- Browser parity with a real workspace, Google Sheets-free flows, keyboard operation, locale switching and rollback remain to be verified.
