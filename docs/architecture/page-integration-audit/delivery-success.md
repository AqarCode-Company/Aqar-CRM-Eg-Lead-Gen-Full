# Page and data integration inventory — delivery-success

Source snapshot: `9fead45f4a8f2f61eddaf24aa4390f638f1c9af1` (current PR head before this documentation-only snapshot update).

This is a static import trace. Actions and collections are candidates reachable from the page, including shared service modules. A candidate is not proof that a particular control executes it. Verify handler calls, workspace scope and runtime results before marking a route accepted.

All data actions use the authenticated data API through `@aqar/api-client` (normally `POST /api/db/<action>`). Generic reads use `query` / `get` with a collection. Server dispatch and SQL live under `api/_lib/`.

| Route | Entry | Data actions / collections in reachable modules |
| --- | --- | --- |
| `/delivery-success` | `apps/delivery-success/app/(app)/delivery-success/page.tsx` | `delivery-checklist-page`, `delivery-checklist-save`, `delivery-deliverable-save`, `delivery-milestone-save`, `delivery-onboarding-start`, `delivery-project-save`, `delivery-projects-page` |
| `/` | `apps/delivery-success/app/(app)/page.tsx` |  |
| `/projects` | `apps/delivery-success/app/(app)/projects/page.tsx` | `delivery-checklist-page`, `delivery-checklist-save`, `delivery-deliverable-save`, `delivery-milestone-save`, `delivery-onboarding-start`, `delivery-project-save`, `delivery-projects-page`, `global-search`, `delivery-project-expansion-link`, `attachment-upload` |
| `/login` | `apps/delivery-success/app/login/page.tsx` |  |
| `/reset-password` | `apps/delivery-success/app/reset-password/page.tsx` |  |

## Source locations

### /delivery-success

- `apps/delivery-success/features/projects/projectService.ts` — `delivery-checklist-page`, `delivery-checklist-save`, `delivery-deliverable-save`, `delivery-milestone-save`, `delivery-onboarding-start`, `delivery-project-save`, `delivery-projects-page`

### /


### /projects

- `apps/delivery-success/features/projects/projectService.ts` — `delivery-checklist-page`, `delivery-checklist-save`, `delivery-deliverable-save`, `delivery-milestone-save`, `delivery-onboarding-start`, `delivery-project-save`, `delivery-projects-page`
- `apps/delivery-success/features/projects/ProjectLinks.tsx` — `global-search`
- `apps/delivery-success/features/projects/ProjectExpansions.tsx` — `delivery-project-expansion-link`
- `apps/delivery-success/features/projects/projectDocumentService.ts` — `attachment-upload`

### /login


### /reset-password




## Verified issue

`delivery-projects-page` omitted company and opportunity fields even though the project detail endpoint returns them. The list could not render the linked company or navigate to its CRM card. The list now returns the same IDs and names through workspace-scoped joins. SQL regression tests verify both joins and the response mapping. No production data was changed.
