# Architecture overview

- **Status:** Current on 2026-12-27
- **Audience:** Engineers and contributors

AqarCode CRM is a modular monolith with seven front ends. Seven Next.js applications share one set of packages, call one API, and that API owns one PostgreSQL schema.

```mermaid
flowchart LR
  Apps["apps/* (Next.js App Router)"] --> Pkg["packages/*"]
  Apps -->|"Bearer ID token"| Adapter{Adapter}
  Adapter -->|"Vercel functions"| Fn["api/**"]
  Adapter -->|"Express"| Srv["server.ts"]
  Fn --> Lib["api/_lib"]
  Srv --> Lib
  Lib --> PG[("PostgreSQL, schema crm")]
  Lib --> Ext["Gemini, Resend, Meta, Google Sheets"]
```

## The parts

| Part | Owns | Must not |
| --- | --- | --- |
| `apps/<name>` | Its routes, screens and the copy on them. Which app owns which domain is in the [ownership matrix](./domain-ownership-matrix.md) | Import another application, or hold a design value |
| `packages/*` | What more than one application needs: UI, tokens, sign-in, the API client, contracts, language, permissions | Import from `apps/`. `pnpm run check:boundaries` holds this |
| `api/_lib` | Every business rule, SQL statement and provider call | Trust a workspace or owner sent by the client |
| `api/**`, `server.ts` | Turning an HTTP request into a call to a handler | Contain a rule of their own |
| `db/migrations` | The schema. `db/schema.sql` is a partial snapshot | Change after being applied |

## How a request works

1. The browser holds a Firebase session and sends its ID token. The API verifies the token; the verified user id is the workspace id.
2. `POST /api/db/<action>` reaches `handleDbAction`, which checks the action, the rate limit and, for an API token, its scope.
3. The handler runs parameterised SQL scoped to that workspace. A related record is checked in the same workspace before it is saved.
4. A change of state writes its audit row in the same transaction.

Two actions have no session: a client opens and decides a proposal through a private link. They are described in the [action catalogue](./api-action-catalogue-and-authorization.md).

## Where to read next

- The API: [contract](./api-contract.md) (generated), [conventions](./api-contract-conventions.md), [authorization per action](../security/action-level-authorization-matrix.md)
- The database: [overview](../database/overview.md), [architecture map](../database/architecture-map.md), [tables](../database/schema-inventory.md) (generated)
- Domains: [context map](../domain/context-map.md), [entities](../domain/canonical-entity-registry.md), [workflows](./workflows-catalog-and-diagrams.md)
- The plan: [general plan](./general-plan.md), [execution backlog](./execution-backlog.md), [decisions](../decisions/decision-log.md)
- What runs where: [deployment](../deployment/overview.md)
# Research and solution provenance

The [research-to-solution data flow](research-solution-data-flow.md) describes the workspace-qualified
relationship, its two application views, and the transaction used when creating a linked brief.
