# Workflow Engine Design

- **Purpose:** Define a reusable, versioned workflow and automation foundation that coordinates domain records without becoming a second database for them.
- **Source baseline:** `main` plus implementation branch `Feat/platform-workflow-foundation`, verified 2026-12-20.
- **Status:** Backend foundation implemented in draft PR #190; runtime remains unavailable on `main` until review and merge.
- **Related:** [Context Map](context-map.md) (C12), [Domain Event Catalogue](domain-event-catalogue.md), [Target-State Logical ERD](../architecture/target-state-logical-erd.md), [Universal Platform Evolution Plan](../roadmap/universal-platform-evolution-plan.md).

## 1. What already exists (the workflow registry)

These are real, hard-coded workflows. The new engine must not replace them by renaming.

| Existing workflow | Owner | Mechanism | Is it a workflow engine? |
|---|---|---|---|
| Sales pipeline | CRM core | `pipeline_stages`, opportunity `stage_code`/`status` | No: a sales process vocabulary |
| Social post lifecycle | Social | `social_posts.status` + atomic claim | No: one aggregate's state machine |
| Campaign sending | Sales engagement | `campaigns.status`, targets/sends, comms outbox | Partly: a queue with states |
| Comms outbox delivery | Communications | `comms_outbox.status`, claim, results | No: a delivery queue |
| Extraction jobs | Jobs | `jobs`/`job_items` states | No: a batch runner |
| Assistant proposal review | AI assistant | `assistant_proposals.status` | No: one approval state |
| Channel feed retry | Channels | `last_status`, failure backoff | No: a retry policy |

The engine's job is to generalize *orchestration* (definitions, versions, instances, transitions, approvals, history), not to absorb these aggregates.

## 2. Ownership and boundaries

- **Context:** C12 Workflow & Automation (generic, supporting).
- **Owns:** definitions, immutable published versions, runtime instances, stage runs, approvals, assignments and the execution event log.
- **Does not own:** Idea, Research, Solution, Opportunity, Company, Client or Communication state. A workflow references them by subject type and id, and changes them only through their domain commands.
- **Rule:** business status and workflow status are separate fields in separate tables. A stage transition may *request* a domain command; it never writes the domain table directly.

## 3. Aggregates and logical model

### 3.1 Definition side (versioned)

| Entity | Key fields | Rules |
|---|---|---|
| `workflow_templates` | id, workspace_id, template_key, name, description, timestamps | One template key per workspace |
| `workflow_template_versions` | id, template_id, workspace_id, version_no, status (`draft` / `published` / `retired`), published_at, created_by_uid | API never edits a published version; revision creates a new draft |
| `workflow_stage_definitions` | id, template_version_id, workspace_id, stage_key, name, position, is_terminal, approval_required, input_schema | Belongs to one version; unique key and position per version |
| `workflow_transition_rules` | id, template_version_id, workspace_id, transition_key, from_stage_id, to_stage_id, required_input_keys | Endpoints must be stages of the same version |

`input_schema` and `required_input_keys` are validated against a small declarative vocabulary. They are not executable code or a general expression language.

The current backend does not persist conditional guards or an `on_rejection` route. The pure decision module supports a rejected-approval route, but the runtime API and migration in draft PR #190 do not expose that behavior yet; keep it out of claims about the persisted runtime.

### 3.2 Runtime side

| Entity | Key fields | Rules |
|---|---|---|
| `workflow_instances` | id, workspace_id, template_version_id, current_stage_id, title, status (`active` / `paused` / `completed` / `cancelled`), version, start_idempotency_key | Pins one published version; no generic subject binding yet |
| `workflow_stage_runs` | id, workflow_instance_id, workspace_id, stage_definition_id, run_no, status, input_data, entered_at, exited_at | One active run per instance |
| `workflow_assignments` | id, workflow_instance_id, stage_run_id, workspace_id, assignee_uid, status | Owner-only until workspace membership exists |
| `workflow_approvals` | id, workflow_instance_id, stage_run_id, workspace_id, request_no, status, decision_note, decided_at | One numbered request per stage run |
| `workflow_events` | id, workspace_id, workflow_instance_id, stage_run_id, event_type, actor_uid, payload jsonb, idempotency_key, created_at | Append-only through application APIs; idempotency is unique per instance |

Every table is workspace-scoped with a `unique (workspace_id, id)` parent key so children can use composite tenant-qualified FKs (the `0016`/`0025` pattern).

## 4. State machines

```
Template:   one stable workspace-owned identity
Version:    draft ──publish──► published (immutable)
Instance:   active ──pause──► paused ──resume──► active
            active | paused ──cancel──► cancelled
            active ──complete──► completed
Stage run:  active ──exit──► completed | cancelled
Approval:   pending ──decide──► approved | rejected
```

## 5. Runtime invariants

1. **Pinned version.** An instance reads only its pinned version. Publishing a new version never changes a running instance; an upgrade is an explicit, audited command.
2. **Conditional transition.** A transition is one transaction: verify the instance is `running`, the current stage matches, the actor is authorized, the guard holds, and the idempotency key is unused. Then update the instance/stage run and append the event.
3. **Idempotency.** `(workspace_id, instance_id, idempotency_key)` is unique for non-null keys. A retried request returns the original result, not a second stage run.
4. **Concurrency.** Row-version (`xmin`) or `select ... for update` guards the instance; two concurrent transitions cannot both win.
5. **No provider I/O inside the transaction.** External effects go through the outbox (`comms_outbox` or a new workflow outbox) after commit.
6. **Approval authority.** An approval requires an authorized actor; with no role model yet the actor is the workspace user, and this is an explicit limitation (D-002).
7. **Append-only history.** Application APIs append events and expose no event update/delete action; correcting a mistake produces a compensating event.
8. **No arbitrary writes.** Stage actions map to a declared domain command allow-list, not to generic CRUD.

## 6. API contract (proposed)

| Action | Purpose | Auth |
|---|---|---|
| `workflow-template-list` | List workspace templates and latest version | Workspace session |
| `workflow-template-create` / `workflow-template-revise` | Create a template or a new editable version | Workspace session |
| `workflow-template-publish` | Validate and publish a draft version | Workspace session |
| `workflow-start` / `workflow-instance-get` | Start an instance / read its snapshot | Workspace session |
| `workflow-transition` / `workflow-complete` | Advance a stage / complete a terminal stage | Workspace session |
| `workflow-approval-request` / `workflow-approval-decide` | Request and record an approval | Workspace session |
| `workflow-control` / `workflow-reopen` | Pause, resume, cancel, or audibly reopen | Workspace session |
| `workflow-assignment-set` | Assign the current stage to the workspace owner | Workspace session |

API tokens get no workflow scope in the first version.

## 7. Authorization

- Workspace from verified identity; every child row carries the same workspace and composite FKs.
- Actor recorded from the session; a client-supplied actor is ignored.
- Assignments and approvals are workspace-user scoped until a membership/role model exists (D-002). Record this as a limitation, not a finished design.
- Subject authorization: starting a workflow for an Idea/Opportunity requires that the subject exists in the workspace (server-side check).

## 8. Migration sequence

Migration `0036_workflow_foundation.sql` creates the definitions and runtime records together, plus indexes and tenant-qualified constraints. The validation template is seeded through the authenticated workflow API rather than a database seed.

Migration `0036_workflow_foundation.sql` is additive and has a paired down migration. It indexes workspace/status lookups and child foreign-key paths. Application API tests cover tenant isolation, published-version pinning and duplicate idempotency keys.

## 9. First validating workflow

Pick a cross-sector process that already spans domains but is not a sales pipeline. Candidate: **Idea validation and conversion** (Idea → research notes → validated → converted). It exercises the engine against the real Idea aggregate while keeping Idea status separate from workflow status. A second candidate is **client onboarding** once the client-success gap is decided.

The template must not encode any industry-specific logic; sector behavior stays in the domain records.

## 10. Tests

- **Unit:** guard evaluation, transition table, version pinning.
- **PostgreSQL:** published-version API immutability and pinning; instance isolation across workspaces; stale and duplicate transition handling; child rows with foreign parent rejected.
- **Contract:** every action in `DB_ACTIONS` and OpenAPI.
- **UI:** template editor is out of scope until the runtime is reliable (per the evolution plan).

## 11. Acceptance criteria

1. A running instance is never altered by publishing a new version.
2. Two concurrent transitions produce exactly one stage run and one event.
3. A retried request with the same idempotency key performs no second transition.
4. Every event has actor, workspace, instance, operation, timestamp and payload.
5. No stage action writes a domain table directly; it calls the declared command.
6. Cross-workspace parent/child rows are refused by tests.

## 12. Open questions

1. Which supported domain subject bindings should be added after ResearchProject and Idea ownership is finalized?
2. Which domain commands are allowed from stage actions in the first release?
3. Should automation rules (event → condition → action) be a second aggregate on the same runtime, or a separate scheduler consuming workflow events?
4. How are assignments resolved before the membership model exists?
