# Page and data integration inventory — market-research

Source snapshot: `ca4aaff0e2d8d205a42acfed7f6888523c21159a`.

This is a static import trace. Actions and collections are candidates reachable from the page, including shared service modules. A candidate is not proof that a particular control executes it. Verify handler calls, workspace scope and runtime results before marking a route accepted.

All data actions use the authenticated data API through `@aqar/api-client` (normally `POST /api/db/<action>`). Generic reads use `query` / `get` with a collection. Server dispatch and SQL live under `api/_lib/`.

| Route | Entry | Data actions / collections in reachable modules |
| --- | --- | --- |
| `/competitors/[id]` | `apps/market-research/app/(app)/competitors/[id]/page.tsx` | `competitor-compare`, `competitor-markets-set`, `competitor-overview`, `market-insights`, `competitorCompanyLinks` (collection), `competitorFindings` (collection), `competitorPricingObservations` (collection), `competitorServices` (collection), `competitors` (collection) |
| `/competitors/compare` | `apps/market-research/app/(app)/competitors/compare/page.tsx` | `competitor-compare`, `competitor-markets-set`, `competitor-overview`, `market-insights`, `competitorCompanyLinks` (collection), `competitorFindings` (collection), `competitorPricingObservations` (collection), `competitorServices` (collection), `competitors` (collection) |
| `/competitors/import` | `apps/market-research/app/(app)/competitors/import/page.tsx` |  |
| `/competitors/insights` | `apps/market-research/app/(app)/competitors/insights/page.tsx` | `competitor-compare`, `competitor-markets-set`, `competitor-overview`, `market-insights`, `competitorCompanyLinks` (collection), `competitorFindings` (collection), `competitorPricingObservations` (collection), `competitorServices` (collection), `competitors` (collection) |
| `/competitors/intelligence` | `apps/market-research/app/(app)/competitors/intelligence/page.tsx` | `competitor-compare`, `competitor-markets-set`, `competitor-overview`, `market-insights`, `competitorCompanyLinks` (collection), `competitorFindings` (collection), `competitorPricingObservations` (collection), `competitorServices` (collection), `competitors` (collection) |
| `/competitors/overview` | `apps/market-research/app/(app)/competitors/overview/page.tsx` | `competitor-compare`, `competitor-markets-set`, `competitor-overview`, `market-insights`, `competitorCompanyLinks` (collection), `competitorFindings` (collection), `competitorPricingObservations` (collection), `competitorServices` (collection), `competitors` (collection) |
| `/competitors` | `apps/market-research/app/(app)/competitors/page.tsx` | `competitor-compare`, `competitor-markets-set`, `competitor-overview`, `market-insights`, `competitorCompanyLinks` (collection), `competitorFindings` (collection), `competitorPricingObservations` (collection), `competitorServices` (collection), `competitors` (collection) |
| `/competitors/settings` | `apps/market-research/app/(app)/competitors/settings/page.tsx` | `competitor-compare`, `competitor-markets-set`, `competitor-overview`, `market-insights`, `competitorCompanyLinks` (collection), `competitorFindings` (collection), `competitorPricingObservations` (collection), `competitorServices` (collection), `competitors` (collection) |
| `/evidence` | `apps/market-research/app/(app)/evidence/page.tsx` | `query`, `evidence-link-delete`, `evidence-link-save`, `evidence-source-save`, `page-change-review`, `page-changes` |
| `/research/[id]` | `apps/market-research/app/(app)/research/[id]/page.tsx` | `research-brief-links`, `ideas-page`, `research-brief`, `research-finding-save`, `research-item-save`, `research-project-get`, `research-project-save`, `research-project-transition`, `research-projects-page`, `research-validation-save`, `web-search-decide`, `web-search-results`, `web-search-run`, `evidence-link-delete`, `evidence-link-save`, `evidence-source-save`, `page-change-review`, `page-changes` |
| `/research/[id]/report` | `apps/market-research/app/(app)/research/[id]/report/page.tsx` | `research-brief-links`, `ideas-page`, `research-brief`, `research-finding-save`, `research-item-save`, `research-project-get`, `research-project-save`, `research-project-transition`, `research-projects-page`, `research-validation-save`, `web-search-decide`, `web-search-results`, `web-search-run`, `evidence-link-delete`, `evidence-link-save`, `evidence-source-save`, `page-change-review`, `page-changes` |
| `/research` | `apps/market-research/app/(app)/research/page.tsx` | `research-brief-links`, `ideas-page`, `research-brief`, `research-finding-save`, `research-item-save`, `research-project-get`, `research-project-save`, `research-project-transition`, `research-projects-page`, `research-validation-save`, `web-search-decide`, `web-search-results`, `web-search-run`, `evidence-link-delete`, `evidence-link-save`, `evidence-source-save`, `page-change-review`, `page-changes` |
| `/systems` | `apps/market-research/app/(app)/systems/page.tsx` | `hospitality-systems-add`, `market-systems-map`, `pain-idea`, `prospects-coverage`, `ideas-page`, `research-brief`, `research-finding-save`, `research-item-save`, `research-project-get`, `research-project-save`, `research-project-transition`, `research-projects-page`, `research-validation-save`, `web-search-decide`, `web-search-results`, `web-search-run` |
| `/login` | `apps/market-research/app/login/page.tsx` |  |
| `/` | `apps/market-research/app/page.tsx` |  |
| `/reset-password` | `apps/market-research/app/reset-password/page.tsx` |  |

## Source locations

### /competitors/[id]

- `apps/market-research/features/competitors/competitorService.ts` — `competitor-compare`, `competitor-markets-set`, `competitor-overview`, `market-insights`, `competitorCompanyLinks` (collection), `competitorFindings` (collection), `competitorPricingObservations` (collection), `competitorServices` (collection), `competitors` (collection)

### /competitors/compare

- `apps/market-research/features/competitors/competitorService.ts` — `competitor-compare`, `competitor-markets-set`, `competitor-overview`, `market-insights`, `competitorCompanyLinks` (collection), `competitorFindings` (collection), `competitorPricingObservations` (collection), `competitorServices` (collection), `competitors` (collection)

### /competitors/import


### /competitors/insights

- `apps/market-research/features/competitors/competitorService.ts` — `competitor-compare`, `competitor-markets-set`, `competitor-overview`, `market-insights`, `competitorCompanyLinks` (collection), `competitorFindings` (collection), `competitorPricingObservations` (collection), `competitorServices` (collection), `competitors` (collection)

### /competitors/intelligence

- `apps/market-research/features/competitors/competitorService.ts` — `competitor-compare`, `competitor-markets-set`, `competitor-overview`, `market-insights`, `competitorCompanyLinks` (collection), `competitorFindings` (collection), `competitorPricingObservations` (collection), `competitorServices` (collection), `competitors` (collection)

### /competitors/overview

- `apps/market-research/features/competitors/competitorService.ts` — `competitor-compare`, `competitor-markets-set`, `competitor-overview`, `market-insights`, `competitorCompanyLinks` (collection), `competitorFindings` (collection), `competitorPricingObservations` (collection), `competitorServices` (collection), `competitors` (collection)

### /competitors

- `apps/market-research/features/competitors/competitorService.ts` — `competitor-compare`, `competitor-markets-set`, `competitor-overview`, `market-insights`, `competitorCompanyLinks` (collection), `competitorFindings` (collection), `competitorPricingObservations` (collection), `competitorServices` (collection), `competitors` (collection)

### /competitors/settings

- `apps/market-research/features/competitors/competitorService.ts` — `competitor-compare`, `competitor-markets-set`, `competitor-overview`, `market-insights`, `competitorCompanyLinks` (collection), `competitorFindings` (collection), `competitorPricingObservations` (collection), `competitorServices` (collection), `competitors` (collection)

### /evidence

- `apps/market-research/features/evidence/evidenceRecords.ts` — `query`
- `apps/market-research/features/evidence/evidenceService.ts` — `evidence-link-delete`, `evidence-link-save`, `evidence-source-save`, `page-change-review`, `page-changes`

### /research/[id]

- `apps/market-research/features/research/ResearchBriefLinksPanel.tsx` — `research-brief-links`
- `apps/market-research/features/research/researchService.ts` — `ideas-page`, `research-brief`, `research-finding-save`, `research-item-save`, `research-project-get`, `research-project-save`, `research-project-transition`, `research-projects-page`, `research-validation-save`, `web-search-decide`, `web-search-results`, `web-search-run`
- `apps/market-research/features/evidence/evidenceService.ts` — `evidence-link-delete`, `evidence-link-save`, `evidence-source-save`, `page-change-review`, `page-changes`

### /research/[id]/report

- `apps/market-research/features/research/ResearchBriefLinksPanel.tsx` — `research-brief-links`
- `apps/market-research/features/research/researchService.ts` — `ideas-page`, `research-brief`, `research-finding-save`, `research-item-save`, `research-project-get`, `research-project-save`, `research-project-transition`, `research-projects-page`, `research-validation-save`, `web-search-decide`, `web-search-results`, `web-search-run`
- `apps/market-research/features/evidence/evidenceService.ts` — `evidence-link-delete`, `evidence-link-save`, `evidence-source-save`, `page-change-review`, `page-changes`

### /research

- `apps/market-research/features/research/ResearchBriefLinksPanel.tsx` — `research-brief-links`
- `apps/market-research/features/research/researchService.ts` — `ideas-page`, `research-brief`, `research-finding-save`, `research-item-save`, `research-project-get`, `research-project-save`, `research-project-transition`, `research-projects-page`, `research-validation-save`, `web-search-decide`, `web-search-results`, `web-search-run`
- `apps/market-research/features/evidence/evidenceService.ts` — `evidence-link-delete`, `evidence-link-save`, `evidence-source-save`, `page-change-review`, `page-changes`

### /systems

- `apps/market-research/features/systems/HospitalityCandidates.tsx` — `hospitality-systems-add`
- `apps/market-research/features/systems/systemsService.ts` — `market-systems-map`, `pain-idea`, `prospects-coverage`
- `apps/market-research/features/research/researchService.ts` — `ideas-page`, `research-brief`, `research-finding-save`, `research-item-save`, `research-project-get`, `research-project-save`, `research-project-transition`, `research-projects-page`, `research-validation-save`, `web-search-decide`, `web-search-results`, `web-search-run`

### /login


### /


### /reset-password




## Verified issue

The findings-to-solutions panel had no loading, empty or retry state. Switching projects could retain the previous project's links until the next response. The panel now resets by project and exposes loading, empty and retry states. The action remains `research-brief-links`; a failed request is distinguished from an empty result. Component tests cover retry and switching projects. Live workspace data was not modified.
