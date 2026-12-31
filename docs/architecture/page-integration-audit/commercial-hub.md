# Page and data integration inventory — commercial-hub

Source snapshot: `ca4aaff0e2d8d205a42acfed7f6888523c21159a`.

This is a static import trace. Actions and collections are candidates reachable from the page, including shared service modules. A candidate is not proof that a particular control executes it. Verify handler calls, workspace scope and runtime results before marking a route accepted.

All data actions use the authenticated data API through `@aqar/api-client` (normally `POST /api/db/<action>`). Generic reads use `query` / `get` with a collection. Server dispatch and SQL live under `api/_lib/`.

| Route | Entry | Data actions / collections in reachable modules |
| --- | --- | --- |
| `/commercial-hub` | `apps/commercial-hub/app/(app)/commercial-hub/page.tsx` | `commercial-proposal-decide`, `commercial-proposal-get`, `commercial-proposal-issue`, `commercial-proposal-link-create`, `commercial-proposal-link-revoke`, `commercial-proposal-revise`, `commercial-proposal-save`, `commercial-proposals`, `commercial-template-delete`, `commercial-template-save`, `commercial-templates`, `company-business-coverage`, `company-card`, `company-pains-get`, `market-pricing-map` |
| `/market-pricing` | `apps/commercial-hub/app/(app)/market-pricing/page.tsx` | `market-pricing-map` |
| `/` | `apps/commercial-hub/app/(app)/page.tsx` |  |
| `/proposals` | `apps/commercial-hub/app/(app)/proposals/page.tsx` | `commercial-proposal-save`, `commercial-proposal-decide`, `commercial-proposal-get`, `commercial-proposal-issue`, `commercial-proposal-link-create`, `commercial-proposal-link-revoke`, `commercial-proposal-revise`, `commercial-proposals`, `commercial-template-delete`, `commercial-template-save`, `commercial-templates`, `company-business-coverage`, `company-card`, `company-pains-get`, `market-pricing-map` |
| `/websites` | `apps/commercial-hub/app/(app)/websites/page.tsx` | `website-pricing-access`, `website-pricing-admin`, `website-pricing-history`, `website-addons-admin`, `website-addons-history`, `website-addons-save` |
| `/websites/pricing` | `apps/commercial-hub/app/(app)/websites/pricing/page.tsx` | `website-pricing-access`, `website-pricing-admin`, `website-pricing-history`, `website-addons-admin`, `website-addons-history`, `website-addons-save` |
| `/login` | `apps/commercial-hub/app/login/page.tsx` |  |
| `/offer` | `apps/commercial-hub/app/offer/page.tsx` |  |
| `/proposals/[id]/documents/[documentId]/print` | `apps/commercial-hub/app/proposals/[id]/documents/[documentId]/print/page.tsx` | `commercial-proposal-decide`, `commercial-proposal-get`, `commercial-proposal-issue`, `commercial-proposal-link-create`, `commercial-proposal-link-revoke`, `commercial-proposal-revise`, `commercial-proposal-save`, `commercial-proposals`, `commercial-template-delete`, `commercial-template-save`, `commercial-templates`, `company-business-coverage`, `company-card`, `company-pains-get`, `market-pricing-map` |
| `/proposals/[id]/print` | `apps/commercial-hub/app/proposals/[id]/print/page.tsx` | `commercial-proposal-decide`, `commercial-proposal-get`, `commercial-proposal-issue`, `commercial-proposal-link-create`, `commercial-proposal-link-revoke`, `commercial-proposal-revise`, `commercial-proposal-save`, `commercial-proposals`, `commercial-template-delete`, `commercial-template-save`, `commercial-templates`, `company-business-coverage`, `company-card`, `company-pains-get`, `market-pricing-map` |
| `/proposals/settlements/[id]/print` | `apps/commercial-hub/app/proposals/settlements/[id]/print/page.tsx` | `commercial-proposal-decide`, `commercial-proposal-get`, `commercial-proposal-issue`, `commercial-proposal-link-create`, `commercial-proposal-link-revoke`, `commercial-proposal-revise`, `commercial-proposal-save`, `commercial-proposals`, `commercial-template-delete`, `commercial-template-save`, `commercial-templates`, `company-business-coverage`, `company-card`, `company-pains-get`, `market-pricing-map` |
| `/reset-password` | `apps/commercial-hub/app/reset-password/page.tsx` |  |

## Source locations

### /commercial-hub

- `apps/commercial-hub/features/proposals/proposalService.ts` — `commercial-proposal-decide`, `commercial-proposal-get`, `commercial-proposal-issue`, `commercial-proposal-link-create`, `commercial-proposal-link-revoke`, `commercial-proposal-revise`, `commercial-proposal-save`, `commercial-proposals`, `commercial-template-delete`, `commercial-template-save`, `commercial-templates`, `company-business-coverage`, `company-card`, `company-pains-get`
- `apps/commercial-hub/features/market-pricing/pricingService.ts` — `market-pricing-map`

### /market-pricing

- `apps/commercial-hub/features/market-pricing/pricingService.ts` — `market-pricing-map`

### /


### /proposals

- `apps/commercial-hub/features/proposals/ProposalsView.tsx` — `commercial-proposal-save`
- `apps/commercial-hub/features/proposals/ProposalOpportunityLink.tsx` — `commercial-proposal-save`
- `apps/commercial-hub/features/proposals/proposalService.ts` — `commercial-proposal-decide`, `commercial-proposal-get`, `commercial-proposal-issue`, `commercial-proposal-link-create`, `commercial-proposal-link-revoke`, `commercial-proposal-revise`, `commercial-proposal-save`, `commercial-proposals`, `commercial-template-delete`, `commercial-template-save`, `commercial-templates`, `company-business-coverage`, `company-card`, `company-pains-get`
- `apps/commercial-hub/features/proposals/CommercialCatalogPicker.tsx` — `commercial-proposal-save`, `commercial-proposals`
- `apps/commercial-hub/features/market-pricing/pricingService.ts` — `market-pricing-map`

### /websites

- `apps/commercial-hub/features/websites/WebsitePricing.tsx` — `website-pricing-access`, `website-pricing-admin`, `website-pricing-history`
- `apps/commercial-hub/features/websites/WebsiteAddonsEditor.tsx` — `website-addons-admin`, `website-addons-history`, `website-addons-save`

### /websites/pricing

- `apps/commercial-hub/features/websites/WebsitePricing.tsx` — `website-pricing-access`, `website-pricing-admin`, `website-pricing-history`
- `apps/commercial-hub/features/websites/WebsiteAddonsEditor.tsx` — `website-addons-admin`, `website-addons-history`, `website-addons-save`

### /login


### /offer


### /proposals/[id]/documents/[documentId]/print

- `apps/commercial-hub/features/proposals/proposalService.ts` — `commercial-proposal-decide`, `commercial-proposal-get`, `commercial-proposal-issue`, `commercial-proposal-link-create`, `commercial-proposal-link-revoke`, `commercial-proposal-revise`, `commercial-proposal-save`, `commercial-proposals`, `commercial-template-delete`, `commercial-template-save`, `commercial-templates`, `company-business-coverage`, `company-card`, `company-pains-get`
- `apps/commercial-hub/features/market-pricing/pricingService.ts` — `market-pricing-map`

### /proposals/[id]/print

- `apps/commercial-hub/features/proposals/proposalService.ts` — `commercial-proposal-decide`, `commercial-proposal-get`, `commercial-proposal-issue`, `commercial-proposal-link-create`, `commercial-proposal-link-revoke`, `commercial-proposal-revise`, `commercial-proposal-save`, `commercial-proposals`, `commercial-template-delete`, `commercial-template-save`, `commercial-templates`, `company-business-coverage`, `company-card`, `company-pains-get`
- `apps/commercial-hub/features/market-pricing/pricingService.ts` — `market-pricing-map`

### /proposals/settlements/[id]/print

- `apps/commercial-hub/features/proposals/proposalService.ts` — `commercial-proposal-decide`, `commercial-proposal-get`, `commercial-proposal-issue`, `commercial-proposal-link-create`, `commercial-proposal-link-revoke`, `commercial-proposal-revise`, `commercial-proposal-save`, `commercial-proposals`, `commercial-template-delete`, `commercial-template-save`, `commercial-templates`, `company-business-coverage`, `company-card`, `company-pains-get`
- `apps/commercial-hub/features/market-pricing/pricingService.ts` — `market-pricing-map`

### /reset-password




## Verified proposal search finding

`ProposalsView` used to load only the first 100 records, then search those locally. The server's `commercial-proposals` action supports search, status, and a stable keyset cursor. The screen now sends filters to the server and appends cursor pages with ID-based deduplication; UI coverage checks loading a second page, and PostgreSQL integration coverage checks that search remains active across pages. Stale responses are ignored, and empty results keep the active filters visible.

The source is `api/_lib/commercialProposals.ts`. Verify the deployed route with an older workspace proposal and an empty search result. Runtime acceptance is pending.
