# Workflow Engine — Phase 2 Implementation Contract

- **Status:** Implemented in [draft PR #190](https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/pull/190); [issue #185](https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/issues/185) remains open until merge and acceptance review.
- **Dependency:** Phase 0–1 foundation merged through [PR #170](https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/pull/170).
- **Source of direction:** [Universal Platform Evolution Plan](../roadmap/universal-platform-evolution-plan.md) §6 and Phase 2.

This contract turns the approved logical workflow model into a bounded backend implementation. It keeps existing CRM, campaign, social and extraction-job lifecycles intact.

## Verified current boundary

- `crm.pipeline_stages` and `crm.opportunities.stage_id` represent a sales pipeline. They are not reusable workflow stages.
- Campaign, social publishing, chatbot and extraction jobs each have their own existing lifecycle and callers.
- Migration `0036_workflow_foundation.sql` adds the first `workflow_*` tables and a generic version-pinned workflow runtime.
- The current workspace identity is one Firebase UID; workspace membership, teams and roles are not implemented.

## Ownership and persistence

| Concept | Proposed storage | Ownership |
|---|---|---|
| Stable template identity | `crm.workflow_templates` | Workspace |
| Immutable template revision | `crm.workflow_template_versions` | Workspace; unique template and version number |
| Stages in a revision | `crm.workflow_stage_definitions` | Workspace and template version |
| Allowed edges and input requirements | `crm.workflow_transition_rules` | Workspace and template version |
| Execution pinned to one published revision | `crm.workflow_instances` | Workspace and template version |
| Actual stage entry, inputs and completion | `crm.workflow_stage_runs` | Workspace, instance and stage definition |
| Current responsibility | `crm.workflow_assignments` | Workspace and stage run |
| Explicit review decision | `crm.workflow_approvals` | Workspace and stage run |
| Append-only lifecycle history | `crm.workflow_events` | Workspace and instance |

All tenant-owned tables carry `workspace_id`. Foreign keys include it wherever a child points to a tenant-owned parent. A workflow instance does not accept arbitrary `subject_type`/`subject_id` links: a future domain binding must name a supported resolver and prove same-workspace access before it is added.

## Runtime rules

1. A draft version and its stage/transition definitions can be edited through the dedicated workflow API. Publishing validates the graph; the API has no update path for published definitions, and revision creates a new draft. Existing instances stay pinned to the published version.
2. Starting an instance requires a published version and pins that exact version for the instance lifetime.
3. A transition locks the instance, checks its expected version, validates the current stage and allowed edge, checks required inputs and approval, and writes the stage run, instance version and event in one transaction.
4. Transition requests carry an idempotency key. Replaying the same request returns the recorded result; reusing a key for a different operation is a conflict.
5. Every read and write derives the workspace from the verified Firebase identity. Caller-provided workspace IDs do not grant access.
6. Assignment is limited to the authenticated workspace owner until membership and role records exist. The API token path gets no workflow permissions by default.
7. Workflow events are written with the state change. Phase 2 emits no external side effects; notifications and automation need a later outbox design.
8. Workflow execution status stays separate from domain status. The engine does not change an opportunity's pipeline stage or an existing job/campaign/social status.
9. Definition immutability is enforced at the authenticated application boundary. Workflow tables are excluded from generic writes; the migration adds no triggers or stored functions. Direct privileged SQL is an operator responsibility, not an application write path.
10. `created_by_uid` and assignment actor checks currently equal `workspace_id` because each workspace has one owner. Replace those checks alongside a reviewed member/role model before supporting multi-user workspaces.

## Validation template

The first template is data passed through the generic template validator, not special behavior inside the engine:

1. **Define the problem** — requires a problem statement.
2. **Collect evidence** — requires at least one evidence item with a source and observed date.
3. **Review evidence** — requires an explicit approval decision.
4. **Record the decision** — requires a decision and rationale, then completes the instance.

The template validates publishing, instance creation, required-input rejection, approval and a successful terminal transition. Conditions are declarative and limited to supported input/approval checks; arbitrary expressions or user-authored code are out of scope.

## API boundary

Use explicit authenticated DB actions for template list/create/publish, instance start/read, stage transition, assignment and approval. Place transaction logic in a dedicated workflow module called by `api/_lib/db.ts`. Keep these tables out of the generic collection/write allowlist. Return stable validation, conflict, forbidden and unavailable error codes; do not return SQL errors or cross-workspace existence details.

## Delivery sequence

1. Add additive migration `0036_workflow_foundation.sql` and paired down migration, with tenant-qualified constraints and supporting child-FK indexes.
2. Implement template validation and version publication.
3. Implement start, transition, assignment, approval and event persistence in explicit transactions.
4. Add one validation template fixture and PostgreSQL integration coverage.
5. Update API contract, domain registry, architecture docs, backlog and documentation index from verified code.
6. Keep the workflow designer UI as a later delivery after the server contract is proven.

## Acceptance evidence

- Fresh migration replay and rollback on a disposable PostgreSQL database.
- Positive lifecycle from a published template through approved completion.
- Negative tests for cross-workspace access, draft/retired template start, published-version mutation, disallowed transition, missing input, missing approval and unsupported assignee.
- Concurrency and idempotency tests for stale instance versions and duplicate transition keys.
- Confirmation that generic DB write actions and API tokens cannot bypass the workflow service.
- Fresh-database migration replay and confirmation that no triggers or stored functions are introduced.
- Regenerated API contract and passing server/client typecheck, full tests, lint, docs check and build.
