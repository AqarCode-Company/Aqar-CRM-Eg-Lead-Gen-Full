# API and Service Boundaries

## Verified topology

```mermaid
flowchart TD
  UI[React feature routes] --> SVC[Feature services and packages/api-client]
  SVC --> ADAPTER[Authenticated HTTP / API adapter]
  ADAPTER --> RUNTIME{Runtime adapter}
  RUNTIME --> EXPRESS[Express server.ts]
  RUNTIME --> VERCEL[api/* serverless functions]
  EXPRESS --> SHARED[api/_lib/* shared handlers]
  VERCEL --> SHARED
  SHARED --> DB[(PostgreSQL via pg)]
  SHARED --> EXT[External providers]
```

The architecture overview documents server-only PostgreSQL access and workspace isolation. `apps/crm-sales/features/crm/crmService.ts` contains client-side service operations; `api/_lib/dbActions.ts` defines database actions; `api/_lib/db.ts` is a large server-side implementation. API route adapters are organized under `api/db`, `api/v1`, `api/channels`, `api/social`, `api/cron`, `api/webhooks`, `api/email`, and `api/sheets`.

## Existing feature/service ownership (initial)

| Feature | Frontend route | Service/API evidence | Notes |
|---|---|---|---|
| Companies | `/companies` | `crmService.ts` company CRUD | Company detail route is nested |
| Contacts | `/contacts` | `crmService.ts` contact CRUD | Company relationship |
| Opportunities | `/opportunities` | `crmService.ts` opportunity operations | Stage transition exists |
| Activities | `/activities`, `/follow-ups` | `crmService.ts` activity/follow-up operations | Reuse for client engagement timeline |
| Competitors | `/competitors` | competitor modules under `api/_lib` | Includes insights/import/compare/settings |
| Assistant | `/assistant` | `assistant.ts`, `proposalApply.ts`, tools/providers | Internal assistant proposal is distinct |
| Campaigns | `/campaigns` | `campaigns.ts` | Verify ICP relation and automation |
| Jobs | `/jobs` | `jobs.ts` | Background processing |
| Social/channels | `/social`, `/channels` | social and channel modules | Trace shared delivery/retry/consent |
| Websites | `/websites` | website pricing/add-on modules | Separate product capability |
| Matching | `/matching` | work matching modules | Verify whether unrelated to future workflows |

## Required API contract for new domains

- Keep runtime adapters thin; domain logic belongs in shared server-side modules.
- Validate all payloads server-side using existing project conventions (Zod is a dependency; confirm exact usage per handler).
- Derive workspace identity from verified auth context, never from a trusted client-supplied workspace ID alone.
- Enforce record-level access for client-specific research.
- Keep domain lifecycle status separate from workflow runtime status.
- Use transactional, idempotent workflow transitions; emit audit/event records after validated state changes.
- Preserve existing API response and error conventions; document any versioned contract changes.
- Add tests for unauthenticated, cross-workspace, unauthorized role, invalid transition, duplicate request, and concurrent transition scenarios.

## Not yet verified

A complete action-to-route map, exact action count, auth middleware coverage, rate-limit policy per endpoint, request/response schemas, and external webhook contracts remain outstanding. Do not use this document as proof that every route has been reviewed.
