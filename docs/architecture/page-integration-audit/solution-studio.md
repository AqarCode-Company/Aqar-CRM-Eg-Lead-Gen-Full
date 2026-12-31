# Page and data integration inventory — solution-studio

Source snapshot: `ca4aaff0e2d8d205a42acfed7f6888523c21159a`.

This is a static import trace. Actions and collections are candidates reachable from the page, including shared service modules. A candidate is not proof that a particular control executes it. Verify handler calls, workspace scope and runtime results before marking a route accepted.

All data actions use the authenticated data API through `@aqar/api-client` (normally `POST /api/db/<action>`). Generic reads use `query` / `get` with a collection. Server dispatch and SQL live under `api/_lib/`.

| Route | Entry | Data actions / collections in reachable modules |
| --- | --- | --- |
| `/briefs` | `apps/solution-studio/app/(app)/briefs/page.tsx` |  |
| `/` | `apps/solution-studio/app/(app)/page.tsx` |  |
| `/solution-studio` | `apps/solution-studio/app/(app)/solution-studio/page.tsx` | `market-systems-map`, `solution-brief-save`, `solution-briefs-page`, `solution-requirement-delete`, `solution-requirement-save`, `solution-requirement-update`, `solution-risk-delete`, `solution-risk-save`, `solution-risk-update` |
| `/solutions/[id]` | `apps/solution-studio/app/(app)/solutions/[id]/page.tsx` | `market-systems-map`, `solution-brief-save`, `solution-briefs-page`, `solution-requirement-delete`, `solution-requirement-save`, `solution-requirement-update`, `solution-risk-delete`, `solution-risk-save`, `solution-risk-update`, `research-brief-links`, `solution-features-page`, `commercial-proposals`, `delivery-projects-page`, `solution-blueprint-get`, `solution-brief-provenance` |
| `/solutions` | `apps/solution-studio/app/(app)/solutions/page.tsx` | `market-systems-map`, `solution-brief-save`, `solution-briefs-page`, `solution-requirement-delete`, `solution-requirement-save`, `solution-requirement-update`, `solution-risk-delete`, `solution-risk-save`, `solution-risk-update` |
| `/templates` | `apps/solution-studio/app/(app)/templates/page.tsx` | `workflow-template-list` |
| `/login` | `apps/solution-studio/app/login/page.tsx` |  |
| `/reset-password` | `apps/solution-studio/app/reset-password/page.tsx` |  |

## Source locations

### /briefs


### /


### /solution-studio

- `apps/solution-studio/features/solutions/solutionService.ts` — `market-systems-map`, `solution-brief-save`, `solution-briefs-page`, `solution-requirement-delete`, `solution-requirement-save`, `solution-requirement-update`, `solution-risk-delete`, `solution-risk-save`, `solution-risk-update`

### /solutions/[id]

- `apps/solution-studio/features/solutions/solutionService.ts` — `market-systems-map`, `solution-brief-save`, `solution-briefs-page`, `solution-requirement-delete`, `solution-requirement-save`, `solution-requirement-update`, `solution-risk-delete`, `solution-risk-save`, `solution-risk-update`
- `apps/solution-studio/features/solutions/SolutionResearchLinks.tsx` — `research-brief-links`
- `apps/solution-studio/features/solutions/SolutionVersionsPanel.tsx` — `solution-brief-save`
- `apps/solution-studio/features/solutions/SolutionBlueprintPanel.tsx` — `solution-features-page`
- `apps/solution-studio/features/solutions/SolutionHandoffPanel.tsx` — `commercial-proposals`, `delivery-projects-page`, `delivery-project-get`, `solution-blueprint-get`, `solution-brief-provenance`, `solution-brief-link-proposal`, `solution-blueprint-save`

### /solutions

- `apps/solution-studio/features/solutions/solutionService.ts` — `market-systems-map`, `solution-brief-save`, `solution-briefs-page`, `solution-requirement-delete`, `solution-requirement-save`, `solution-requirement-update`, `solution-risk-delete`, `solution-risk-save`, `solution-risk-update`

### /templates

- `apps/solution-studio/features/workflow/workflowService.ts` — `workflow-template-list`

### /login


### /reset-password




## Verified handoff display finding

The blueprint retains the project ID and `delivery-project-get` returns its name. The panel fetches the linked record and offers a retry if it cannot be read. The project picker searches project and linked company names through `delivery-projects-page` and follows its cursor for later pages. Changing the search preserves the selected project.
