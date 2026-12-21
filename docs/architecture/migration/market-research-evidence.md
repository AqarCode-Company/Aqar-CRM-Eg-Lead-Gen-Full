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

Local TypeScript checks and the Market Research Vitest suite passed with 10 tests. A Next.js production build with Webpack completed and listed all routes above. The local Turbopack build could not connect to its loopback worker. The standard CI build remains to be checked on the published revision.

Browser parity with a real workspace, including Google Sheets, finding conversion, keyboard operation, locale switching and rollback, remains to be verified. Keep the PR in draft until the parent stack and acceptance evidence are ready.
