# Market Research migration evidence

Issue [#222](https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/issues/222) tracks the P3 migration. The legacy Vite routes remain available for comparison and rollback.

## Route mapping

| Legacy surface | Next.js destination | Implementation |
| --- | --- | --- |
| Competitor directory | `/competitors` | Directory, filters, paging and record creation |
| Competitor record | `/competitors/[id]` | Detail sections, evidence and linked companies |
| Overview | `/competitors/overview` | Workspace totals and recent records |
| Import | `/competitors/import` | File, pasted table and Google Sheets input, mapping, preview and explicit confirmation |
| Comparison | `/competitors/compare` | Selection of two to four records and comparison of stored observations |
| Market intelligence | `/competitors/intelligence` | Needs, pains, findings, review and opportunity conversion |
| Insights | `/competitors/insights` | Coverage and verification summaries |
| Settings | `/competitors/settings` | Possible duplicate review queue |

The new subview URLs support direct navigation and browser history. The app uses the existing API actions and collection interface. Configure `NEXT_PUBLIC_API_BASE_URL` and `NEXT_PUBLIC_SHEETS_API_URL` when the existing API is served on a different origin. The defaults use same-origin paths.

## Verification

On `be99919` (route gates, app tests and doc update for the four subviews; the views and import landed in `68bb800` and `9050f21`):

- Local TypeScript check: root `tsc --noEmit` exits 0.
- Market Research Vitest suite: 17 tests across 9 files pass, covering directory, detail, overview, compare, intelligence, insights, settings and import.
- Next.js production build (Turbopack) compiles and lists `/competitors`, `/competitors/[id]`, `/competitors/overview`, `/competitors/import`, `/competitors/compare`, `/competitors/intelligence`, `/competitors/insights`, `/competitors/settings` and `/login`.
- GitHub Actions CI (`workflow_dispatch`, run 50922480760): "Verify application" passed.
- Legacy Vite suite: 850 tests passed across 110 files - the legacy app remains deployable for rollback.
- Repository gates: package boundaries, style layer and docs checks are clean.

Browser parity with a real workspace, including Google Sheets, finding conversion, keyboard operation, locale switching and rollback, remains to be verified. Keep the PR in draft until the parent stack and acceptance evidence are ready.
