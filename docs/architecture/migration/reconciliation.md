# Migration reconciliation

- **Status:** Current on 2026-12-27
- **Purpose:** Say where every legacy workflow, integration and test went, so `src/` can be removed one day without losing one of them. Routes are reconciled in the [acceptance matrix](./acceptance-matrix.md).
- **Backlog rows:** B-72, B-73 and B-74 in the [execution backlog](../execution-backlog.md).

## 1. Workflows

The numbers are the sections of the [workflow catalogue](../workflows-catalog-and-diagrams.md). The API side of every workflow is still the one in `api/_lib`; what moved is the screen.

| Workflow | Where it lives now |
|---|---|
| 1. Request, identity, tenant | `packages/auth`, `packages/tenant-context`, `packages/api-client`, `packages/permissions` |
| 2. Company, contact, opportunity, activity | crm-sales: `/companies`, `/contacts`, `/opportunities`, `/activities`, `/follow-ups` |
| 3. Prospect qualification | crm-sales: `/prospects` |
| 4. Spreadsheet import | growth-operations: `/imports`; competitors in market-research: `/competitors/import` |
| 5. Competitors and market evidence | market-research: `/competitors` and its pages, `/evidence`, `/research` |
| 6. Assistant, providers, applying proposals | growth-operations: `/assistant`, with keys and models in `/settings` |
| 7. Extraction jobs | growth-operations: `/jobs` |
| 8. Campaigns and outgoing messages | growth-operations: `/campaigns`; the queue is watched on `/reports` |
| 9. Social planning and publishing | growth-operations: `/social` |
| 10. Channel calendars | growth-operations: `/channels` |
| 11. Chatbot | growth-operations: `/social` |
| 12. Website pricing | commercial-hub: `/websites/pricing` |
| 13. Work matching | growth-operations: `/matching` |
| 14. Sign-in, provider connections, webhooks | the sign-in route of each app; webhooks stay in `api/` |
| 15. CI and release | `.github/workflows` |
| 16. Business lifecycle | a target state across the apps, not one screen |
| 17. Workflow engine | growth-operations: `/workflows` |
| 19. Social account connection | growth-operations: `/social`; the return address stays `api/social/oauth.ts` |
| 20. Assistant skills | growth-operations: `/assistant` |
| 21. API tokens | growth-operations: `/settings` |

Sections 18 and 22 of the catalogue are a checklist and an index, not workflows. Work that runs by itself (scheduled posts, calendar pulls, jobs) is watched in the automatic work tab on `/workflows`.

## 2. Integrations

The [integration inventory](./integration-inventory.md) has one row per provider with its route, its credential and the application that owns its screens. Its open follow-ups are still open; they are gaps the legacy app has too, not something the migration lost.

## 3. Tests

46 test files sit in `src/`. Sixteen of them were the only tests of code that the applications had already copied, among them the sending rules, the company fit score and the spreadsheet readers. They now run beside the code the applications use. The suites under `api/` and `tests/` do not depend on `src/` screens and stay where they are.

| Legacy test | What covers it now |
|---|---|
| `src/components/feedback/boundaries.test.tsx` | `apps/crm-sales/features/feedback/SectionBoundary.test.tsx`. The view boundary is the framework's `error.tsx` in each app, held by `tests/error-boundary-heading.test.ts` |
| `src/components/ui/PageHeader.test.tsx` | `packages/ui/src/PageHeader.test.tsx` |
| `src/components/ui/focusRestore.test.ts` | `packages/ui/src/focusRestore.test.ts` |
| `src/components/ui/primitives.guard.test.ts` | Reads the source of the legacy screens and of `packages/ui`. Its rules for the applications are `scripts/check-style-layer.mjs` and `tests/style-layer.test.ts`; `packages/ui/src/Primitives.test.tsx` covers behaviour. The rest retires with `src/` |
| `src/components/ui/tooltipPlacement.test.ts` | `packages/ui/src/tooltipPlacement.test.ts` |
| `src/components/ui/useFocusTrap.test.tsx` | `packages/ui/src/useFocusTrap.test.tsx` |
| `src/features/assistant/providerFailure.test.ts` | `apps/growth-operations/features/assistant/providerFailure.test.ts` |
| `src/features/competitors/__tests__/compare.test.tsx` | `apps/market-research/features/competitors/Compare.test.tsx` and `CompetitorCompare.test.tsx` |
| `src/features/competitors/__tests__/detail.test.tsx` | `apps/market-research/features/competitors/CompetitorDetail.test.tsx` |
| `src/features/competitors/__tests__/direction.test.tsx` | `apps/market-research/features/competitors/CompetitorsDirectory.test.tsx`; direction is also checked by `test:next-locale` |
| `src/features/competitors/__tests__/directory.test.tsx` | `apps/market-research/features/competitors/CompetitorsDirectory.test.tsx` |
| `src/features/competitors/__tests__/i18n.test.ts` | `tests/translation-parity.test.ts`, for every key and not only the competitor ones |
| `src/features/competitors/__tests__/import.test.tsx` | `apps/market-research/features/competitors/CompetitorImport.test.tsx` |
| `src/features/ideas/IdeasView.test.tsx` | `apps/venture-studio/features/ideas/IdeasView.test.tsx` |
| `src/features/social/socialErrors.test.ts` | `apps/growth-operations/features/social/socialErrors.test.ts` and its crm-sales copy |
| `src/features/websites/presets.test.ts` | `apps/commercial-hub/features/websites/presets.test.ts` |
| `src/features/websites/pricing.test.ts` | `apps/commercial-hub/features/websites/pricing.test.ts` |
| `src/features/websites/promptExamples.test.ts` | `apps/commercial-hub/features/websites/promptExamples.test.ts` |
| `src/features/websites/proposal.test.ts` | `apps/commercial-hub/features/websites/proposal.test.ts` |
| `src/features/websites/websitesData.test.ts` | `apps/commercial-hub/features/websites/websitesData.test.ts` |
| `src/firebase/config.test.ts` | No counterpart: it checks how the Vite client reads its own settings. Retires with `src/` |
| `src/firebase/emulator.test.ts` | Tests `resolveAuthEmulatorUrl` from `@aqar/auth`, so it covers the applications already. Move it to `packages/auth` when `src/` goes |
| `src/firebase/errors.test.ts` | `packages/shared-utils/src/errors.test.ts` for the messages. The wrapper it also tests is legacy |
| `src/lib/companyUpdateDiff.test.ts` | `companyUpdateDiff.test.ts` in `apps/crm-sales/features/crm` and `apps/growth-operations/features/crm` |
| `src/lib/competitorFindings.test.ts` | `apps/market-research/features/competitors/competitorFindings.test.ts` |
| `src/lib/competitorFlow.test.ts` | `competitorFindings.test.ts` and `competitorCoverageEvidence.test.ts` in market-research; `importDuplicates.test.ts` in growth-operations |
| `src/lib/competitorImport.test.ts` | `apps/market-research/features/competitors/competitorImport.parsing.test.ts` |
| `src/lib/competitorValidation.test.ts` | No counterpart: nothing but this test and `competitorFlow.test.ts` imports the schemas it checks. Retires with `src/` |
| `src/lib/csvParse.test.ts` | `csvParse.test.ts` in market-research and growth-operations |
| `src/lib/csvParse.workerError.test.ts` | `apps/market-research/features/competitors/csvParse.workerError.test.ts` |
| `src/lib/dataLayerRejection.test.ts` | `packages/api-client/src/dataLayerRejection.test.ts` |
| `src/lib/errors.test.ts` | `packages/shared-utils/src/errors.test.ts` |
| `src/lib/formatting.test.ts` | `packages/ui/src/formatting.test.ts` |
| `src/lib/icp.test.ts` | `apps/growth-operations/features/crm/icp.test.ts` |
| `src/lib/lazyView.test.ts` | `apps/crm-sales/features/feedback/lazyView.test.ts` |
| `src/lib/performance.guard.test.ts` | No counterpart as a whole: it reads the source of the legacy services. Seeding is covered by `apps/growth-operations/features/crm/seedIds.test.ts`. Retires with `src/` |
| `src/lib/requestSequence.test.ts` | `packages/shared-utils/src/requestSequence.test.ts` |
| `src/lib/selectFilter.test.ts` | `packages/shared-utils/src/selectFilter.test.ts` |
| `src/lib/sendPolicy.test.ts` | `apps/growth-operations/features/crm/sendPolicy.test.ts` |
| `src/lib/stageLabels.test.ts` | `apps/crm-sales/features/crm/stageLabels.test.ts` |
| `src/lib/xlsxParse.test.ts` | `xlsxParse.test.ts` in market-research and growth-operations |
| `src/lib/xlsxParse.workerError.test.ts` | `apps/market-research/features/competitors/xlsxParse.workerError.test.ts` |
| `src/services/companyWritePlan.test.ts` | `apps/crm-sales/features/crm/companyWritePlan.test.ts` |
| `src/services/competitorAudit.test.ts` | `apps/market-research/features/competitors/competitorAudit.test.ts` |
| `src/services/pgClient.test.ts` | `packages/api-client/src/callApi.test.ts` |
| `src/types/websitePricing.test.ts` | `apps/commercial-hub/features/websites/WebsitePricing.test.tsx` |

Three files have no counterpart because what they test has none. Everything else can go with `src/`.

## 4. Removing `src/`

Not yet. Measured on 2026-12-27, four things still depend on it:

| Dependency | Evidence | What has to happen |
|---|---|---|
| People use it, and a rollback returns to it | `NEXT_PUBLIC_APP_URL_*` in `packages/ui/src/shell/apps.ts`; [cutover plan](../../migration/cutover-plan.md) | The owner tries the applications with a real account and sets a date; a rollback is rehearsed |
| It is what the root build produces | `index.html`, `vite.config.ts`, `pnpm run build`, `vercel.json` (`outputDirectory: dist`), and the Cloudflare mirror | `aqar-api` keeps only `api/`; the mirror and the public legal pages get another home |
| The API imports three files from it | `api/_lib/websitePricing.ts`, `websiteAddons.ts` and `commercialProposals.ts` | Move that code to a shared package. This can be done now |
| Scripts and tests import it | `scripts/import-*.ts`, `scripts/capture/*`, `tests/crm-core.test.ts` and three more | Point them at the application or package that owns the code, or remove them |

The order is: shared code out of `src/` first, then the date, then one pull request that removes `src/`, `index.html`, `vite.config.ts` and the frontend maps in `docs/architecture/frontend-*.md`, which describe its screens.
