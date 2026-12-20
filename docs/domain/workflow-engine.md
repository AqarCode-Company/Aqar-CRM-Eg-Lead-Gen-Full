# Workflow Engine Design

- **Purpose:** Define a reusable, versioned workflow and automation foundation that coordinates domain records without becoming a second database for them.
- **Source baseline:** Repository snapshot verified 2026-12-20 (no `.git`).
- **Status:** **Definitions, runtime core and approvals implemented** (migration `0034`: templates, versions, stages, transition rules; `0035`: instances, stage runs, append-only events; `0036`: approvals; ten API actions; pure decision core). Assignments, automation rules and the workflow UI remain **design only**.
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
| `workflow_templates` | id, workspace_id, key, name, description, status (`draft` / `published` / `archived`), created_by, timestamps | One template per key per workspace |
| `workflow_template_versions` | id, template_id, workspace_id, version_number, status (`draft` / `published`), published_at, published_by | Immutable once published; `unique (template_id, version_number)` |
| `workflow_stage_definitions` | id, version_id, workspace_id, key, name, kind (`start` / `active` / `approval` / `terminal`), position, required_fields jsonb | Belongs to one version; unique key per version |
| `workflow_transition_rules` | id, version_id, workspace_id, from_stage_id, to_stage_id, name, requires_approval, guard jsonb | From/to must be stages of the same version |

`guard jsonb` is a narrow, declared condition set (required fields, stage checks) - **not** executable code and not a generic expression language. A JSON blob is not a workflow engine; the runtime interprets a fixed vocabulary.

### 3.2 Runtime side

| Entity | Key fields | Rules |
|---|---|---|
| `workflow_instances` | id, workspace_id, template_version_id, subject_type, subject_id, status (`running` / `completed` / `cancelled` / `failed`), current_stage_id, correlation_id, started_by, timestamps | Pins one immutable version; one active instance per (template, subject) |
| `workflow_stage_runs` | id, instance_id, workspace_id, stage_id, entered_at, exited_at, outcome (`pending` / `completed` / `skipped` / `rejected`) | One open run per instance |
| `workflow_assignments` | id, stage_run_id, workspace_id, assignee_id, assigned_at | Assignee is a workspace member (today the sole user) |
| `workflow_approvals` | id, stage_run_id, workspace_id, approver_id, decision (`approved` / `rejected`), reason, decided_at | One decision per approver per run |
| `workflow_events` | id, workspace_id, instance_id, stage_run_id, type, actor, payload jsonb, idempotency_key, occurred_at, sequence | Append-only; `unique (instance_id, idempotency_key)` |

Every table is workspace-scoped with a `unique (workspace_id, id)` parent key so children can use composite tenant-qualified FKs (the `0016`/`0025` pattern).

## 4. State machines

```
Template:   draft ──publish──► published ──archive──► archived
Version:    draft ──publish──► published (immutable)
Instance:   running ──complete──► completed
            running ──cancel────► cancelled
            running ──fail──────► failed
Stage run:  pending ──enter──► active ──exit──► completed | rejected | skipped
Approval:   pending ──decide──► approved | rejected
```

## 5. Runtime invariants

1. **Pinned version.** An instance reads only its pinned version. Publishing a new version never changes a running instance; an upgrade is an explicit, audited command.
2. **Conditional transition.** A transition is one transaction: verify the instance is `running`, the current stage matches, the actor is authorized, the guard holds, and the idempotency key is unused. Then update the instance/stage run and append the event.
3. **Idempotency.** `(instance_id, idempotency_key)` is unique. A retried request returns the original result, not a second stage run.
4. **Concurrency.** Row-version (`xmin`) or `select ... for update` guards the instance; two concurrent transitions cannot both win.
5. **No provider I/O inside the transaction.** External effects go through the outbox (`comms_outbox` or a new workflow outbox) after commit.
6. **Approval authority.** An approval requires an authorized actor; with no role model yet the actor is the workspace user, and this is an explicit limitation (D-002).
7. **Append-only history.** Events are never updated or deleted; correcting a mistake produces a compensating event.
8. **No arbitrary writes.** Stage actions map to a declared domain command allow-list, not to generic CRUD.

## 6. API contract (proposed)

| Action | Purpose | Auth |
|---|---|---|
| `workflow-templates` | List templates with latest version state | Workspace session |
| `workflow-template-get` | One template plus its versions/stages/transitions | Session |
| `workflow-template-save` | Create/update a draft template or draft version | Session |
| `workflow-template-publish` | Publish a draft version (immutable afterwards) | Session |
| `workflow-instances-page` | List instances with filters | Session |
| `workflow-instance-get` | Instance, stage runs, approvals, events | Session |
| `workflow-instance-start` | Start from a published version for a subject | Session |
| `workflow-transition` | Request a transition with an idempotency key | Session |
| `workflow-approve` | Approve or reject a pending approval | Session |
| `workflow-instance-cancel` | Cancel a running instance | Session |

API tokens get no workflow scope in the first version.

## 7. Authorization

- Workspace from verified identity; every child row carries the same workspace and composite FKs.
- Actor recorded from the session; a client-supplied actor is ignored.
- Assignments and approvals are workspace-user scoped until a membership/role model exists (D-002). Record this as a limitation, not a finished design.
- Subject authorization: starting a workflow for an Idea/Opportunity requires that the subject exists in the workspace (server-side check).

## 8. Migration sequence (proposed)

1. `workflow_templates`, `workflow_template_versions`, stage definitions and transition rules. **Implemented in `0034`** with the `workflow-template*` actions.
2. `workflow_instances`, stage runs, events. **Implemented in `0035`** with the `workflow-instance*` and `workflow-transition` actions (approval decisions are recorded on the transition; a dedicated approvals table is still pending).
3. Assignments and approvals. **Approvals implemented in `0036`** (the `workflow-approve` action); assignments stay pending a membership model.
4. One end-to-end template for validation.

Each migration is additive with a down migration, indexes `(workspace_id, status)` and `(instance_id, sequence)`, and a PostgreSQL regression for tenant isolation, version immutability and duplicate idempotency keys.

## 9. First validating workflow

Pick a cross-sector process that already spans domains but is not a sales pipeline. Candidate: **Idea validation and conversion** (Idea → research notes → validated → converted). It exercises the engine against the real Idea aggregate while keeping Idea status separate from workflow status. A second candidate is **client onboarding** once the client-success gap is decided.

The template must not encode any industry-specific logic; sector behavior stays in the domain records.

## 10. Tests

- **Unit:** guard evaluation, transition table, version pinning.
- **PostgreSQL:** published version immutability; instance isolation across workspaces; concurrent transition (one winner); duplicate idempotency key returns the same result; child rows with foreign parent rejected.
- **Contract:** every action in `DB_ACTIONS` and OpenAPI.
- **UI:** template editor is out of scope until the runtime is reliable (per the evolution plan).

## 11. Acceptance criteria

1. A running instance is never altered by publishing a new version.
2. Two concurrent transitions produce exactly one stage run and one event.
3. A retried request with the same idempotency key performs no second transition.
4. Every event has actor, workspace, instance, transition, timestamp and correlation id.
5. No stage action writes a domain table directly; it calls the declared command.
6. Cross-workspace parent/child rows are refused by tests.

## 12. Open questions

1. Is one workflow instance per subject allowed concurrently, or many with a key?
2. Which domain commands are allowed from stage actions in the first release?
3. Should automation rules (event → condition → action) be a second aggregate on the same runtime, or a separate scheduler consuming workflow events?
4. How are assignments resolved before the membership model exists?
