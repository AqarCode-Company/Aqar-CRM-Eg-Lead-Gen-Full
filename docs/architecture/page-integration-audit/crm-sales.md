# Page and data integration inventory — crm-sales

Source snapshot: `ca4aaff0e2d8d205a42acfed7f6888523c21159a`.

This is a static import trace. Actions and collections are candidates reachable from the page, including shared service modules. A candidate is not proof that a particular control executes it. Verify handler calls, workspace scope and runtime results before marking a route accepted.

All data actions use the authenticated data API through `@aqar/api-client` (normally `POST /api/db/<action>`). Generic reads use `query` / `get` with a collection. Server dispatch and SQL live under `api/_lib/`.

| Route | Entry | Data actions / collections in reachable modules |
| --- | --- | --- |
| `/activities` | `apps/crm-sales/app/(app)/activities/page.tsx` | `dashboard`, `reference-data`, `prospect-stage`, `prospects-coverage`, `prospects-list`, `prospects-overview`, `followup-restart`, `followups-list`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `opportunities` (collection), `savedViews` (collection) |
| `/companies/[id]` | `apps/crm-sales/app/(app)/companies/[id]/page.tsx` | `dashboard`, `reference-data`, `company-pain-set`, `company-pains-get`, `company-business-coverage`, `company-business-profile-get`, `company-business-profile-save`, `website-check`, `comms-log`, `comms-timeline`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `opportunities` (collection), `savedViews` (collection), `competitorCompanyLinks` (collection), `competitors` (collection) |
| `/companies` | `apps/crm-sales/app/(app)/companies/page.tsx` | `dashboard`, `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `opportunities` (collection), `savedViews` (collection) |
| `/contacts` | `apps/crm-sales/app/(app)/contacts/page.tsx` | `dashboard`, `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `opportunities` (collection), `savedViews` (collection) |
| `/follow-ups` | `apps/crm-sales/app/(app)/follow-ups/page.tsx` | `dashboard`, `reference-data`, `prospect-stage`, `prospects-coverage`, `prospects-list`, `prospects-overview`, `followup-restart`, `followups-list`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `opportunities` (collection), `savedViews` (collection) |
| `/opportunities` | `apps/crm-sales/app/(app)/opportunities/page.tsx` | `dashboard`, `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `opportunities` (collection), `savedViews` (collection) |
| `/` | `apps/crm-sales/app/(app)/page.tsx` | `dashboard`, `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `opportunities` (collection), `savedViews` (collection) |
| `/prospects` | `apps/crm-sales/app/(app)/prospects/page.tsx` | `prospect-stage`, `prospects-coverage`, `prospects-list`, `prospects-overview` |
| `/style` | `apps/crm-sales/app/(app)/style/page.tsx` |  |
| `/data-deletion/confirmed` | `apps/crm-sales/app/data-deletion/confirmed/page.tsx` |  |
| `/data-deletion` | `apps/crm-sales/app/data-deletion/page.tsx` |  |
| `/login` | `apps/crm-sales/app/login/page.tsx` |  |
| `/privacy-policy` | `apps/crm-sales/app/privacy-policy/page.tsx` |  |
| `/reset-password` | `apps/crm-sales/app/reset-password/page.tsx` |  |
| `/terms` | `apps/crm-sales/app/terms/page.tsx` |  |

## Source locations

### /activities

- `apps/crm-sales/features/crm/crmService.ts` — `dashboard`, `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `opportunities` (collection), `savedViews` (collection)
- `apps/crm-sales/features/prospects/prospectService.ts` — `prospect-stage`, `prospects-coverage`, `prospects-list`, `prospects-overview`
- `apps/crm-sales/features/activities/followupService.ts` — `followup-restart`, `followups-list`

### /companies/[id]

- `apps/crm-sales/features/crm/crmService.ts` — `dashboard`, `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `opportunities` (collection), `savedViews` (collection)
- `apps/crm-sales/features/companies/CompanyPainsCard.tsx` — `company-pain-set`, `company-pains-get`
- `apps/crm-sales/features/companies/CompanyBusinessProfileCard.tsx` — `company-business-coverage`, `company-business-profile-get`, `company-business-profile-save`
- `apps/crm-sales/features/companies/WebsiteCheckCard.tsx` — `website-check`
- `apps/crm-sales/features/crm/commsService.ts` — `comms-log`, `comms-timeline`
- `apps/crm-sales/features/crm/websiteBuilderService.ts` — `competitorCompanyLinks` (collection), `competitors` (collection)

### /companies

- `apps/crm-sales/features/crm/crmService.ts` — `dashboard`, `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `opportunities` (collection), `savedViews` (collection)

### /contacts

- `apps/crm-sales/features/crm/crmService.ts` — `dashboard`, `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `opportunities` (collection), `savedViews` (collection)

### /follow-ups

- `apps/crm-sales/features/crm/crmService.ts` — `dashboard`, `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `opportunities` (collection), `savedViews` (collection)
- `apps/crm-sales/features/prospects/prospectService.ts` — `prospect-stage`, `prospects-coverage`, `prospects-list`, `prospects-overview`
- `apps/crm-sales/features/activities/followupService.ts` — `followup-restart`, `followups-list`

### /opportunities

- `apps/crm-sales/features/crm/crmService.ts` — `dashboard`, `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `opportunities` (collection), `savedViews` (collection)

### /

- `apps/crm-sales/features/crm/crmService.ts` — `dashboard`, `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `opportunities` (collection), `savedViews` (collection)

### /prospects

- `apps/crm-sales/features/prospects/prospectService.ts` — `prospect-stage`, `prospects-coverage`, `prospects-list`, `prospects-overview`

### /style


### /data-deletion/confirmed


### /data-deletion


### /login


### /privacy-policy


### /reset-password


### /terms




## Verified company profile finding

The company overview reads the company row and related contacts, opportunities, activities, attachments and audit records through `fetchCompanyDetailBundle` in `apps/crm-sales/features/crm/crmService.ts`. The business profile is a separate structured value returned by `POST /api/db/company-business-profile-get`. Free-text company notes do not populate profile requirements or system links automatically.

The profile editor saved `requirementLinks`, but the read-only profile omitted them. The change loads `POST /api/db/company-business-coverage` when links exist and displays the requirement and its system, with an error and retry if the lookup fails. The server owns workspace filtering in `api/_lib/companyBusinessProfile.ts`.

The live Royal Hotel Tanta overview showed one contact and one opportunity, zero activity records and zero attachments. This does not prove that any other records are missing from the database. The deployed build may differ from this source snapshot. Verify the profile and linked systems again after deployment using an authorized workspace.
