# Page and data integration inventory — venture-studio

Source snapshot: `ca4aaff0e2d8d205a42acfed7f6888523c21159a`.

This is a static import trace. Actions and collections are candidates reachable from the page, including shared service modules. A candidate is not proof that a particular control executes it. Verify handler calls, workspace scope and runtime results before marking a route accepted.

All data actions use the authenticated data API through `@aqar/api-client` (normally `POST /api/db/<action>`). Generic reads use `query` / `get` with a collection. Server dispatch and SQL live under `api/_lib/`.

| Route | Entry | Data actions / collections in reachable modules |
| --- | --- | --- |
| `/ideas/[id]` | `apps/venture-studio/app/(app)/ideas/[id]/page.tsx` | `idea-convert`, `idea-evaluate`, `idea-get`, `idea-save`, `idea-transition`, `ideas-page`, `research-projects-page`, `audit-history`, `attachment-upload`, `attachments-page` |
| `/ideas` | `apps/venture-studio/app/(app)/ideas/page.tsx` | `idea-convert`, `idea-evaluate`, `idea-get`, `idea-save`, `idea-transition`, `ideas-page`, `research-projects-page` |
| `/opportunity-discovery` | `apps/venture-studio/app/(app)/opportunity-discovery/page.tsx` | `idea-convert`, `idea-evaluate`, `idea-get`, `idea-save`, `idea-transition`, `ideas-page`, `research-projects-page` |
| `/` | `apps/venture-studio/app/(app)/page.tsx` |  |
| `/venture-studio` | `apps/venture-studio/app/(app)/venture-studio/page.tsx` | `idea-convert`, `idea-evaluate`, `idea-get`, `idea-save`, `idea-transition`, `ideas-page`, `research-projects-page` |
| `/login` | `apps/venture-studio/app/login/page.tsx` |  |
| `/reset-password` | `apps/venture-studio/app/reset-password/page.tsx` |  |

## Source locations

### /ideas/[id]

- `apps/venture-studio/features/ideas/ideaService.ts` — `idea-convert`, `idea-evaluate`, `idea-get`, `idea-save`, `idea-transition`, `ideas-page`, `research-projects-page`
- `apps/venture-studio/features/ideas/ideaHistory.ts` — `audit-history`
- `apps/venture-studio/features/ideas/ideaAttachments.ts` — `attachment-upload`, `attachments-page`

### /ideas

- `apps/venture-studio/features/ideas/ideaService.ts` — `idea-convert`, `idea-evaluate`, `idea-get`, `idea-save`, `idea-transition`, `ideas-page`, `research-projects-page`

### /opportunity-discovery

- `apps/venture-studio/features/ideas/ideaService.ts` — `idea-convert`, `idea-evaluate`, `idea-get`, `idea-save`, `idea-transition`, `ideas-page`, `research-projects-page`

### /


### /venture-studio

- `apps/venture-studio/features/ideas/ideaService.ts` — `idea-convert`, `idea-evaluate`, `idea-get`, `idea-save`, `idea-transition`, `ideas-page`, `research-projects-page`

### /login


### /reset-password




## Verified detail navigation finding

The idea detail view retains asynchronous reads across changes to the route ID. A late response for the previous idea can replace the current idea and its form values. The detail session is now keyed by idea ID, so navigation unmounts the old state. The regression test reproduces the failure without the change and passes with it.
