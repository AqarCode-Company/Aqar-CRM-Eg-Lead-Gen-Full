# Sales and Customer Lifecycle Model

- **Purpose:** Define the lead-to-customer lifecycle on the entities that exist, name the gaps, and decide whether a Client Success domain is justified.
- **Source baseline:** Repository snapshot verified 2026-12-20 (no `.git`). Grounded in the [Canonical Entity Registry](canonical-entity-registry.md), [Context Map](context-map.md), [Requirements Traceability](requirements-traceability.md) and the handler audits.
- **Status:** Design (Phase 4). No schema is authorized by this document; it is the model a migration would be reviewed against.

## 1. Current reality

| Lifecycle step | Existing evidence | Status |
|---|---|---|
| Lead capture | Companies created by form, quick-add, import or API; source/tag reference data | Exists |
| Qualification | `pipeline_stages` (per sector), prospect buckets, `prospects-*` actions | Exists |
| Coverage of a place | `prospects-coverage`: share contacted, left to 50% and 100%, and the next part to open (BR-50) | Exists |
| Follow-up rounds | `followups-list`, `followup-restart`: who is due, who answered, and who waits for a decision after four attempts (BR-51) | Exists |
| Assignment | None: one Firebase user owns one workspace | **Missing** (needs membership model, D-002) |
| First contact / follow-up | `activities`, `comms_events`/`comms_outbox`, campaigns | Exists |
| Opportunity | `opportunities` with stage, value, probability, status | Exists |
| Negotiation / proposal | Assistant proposals only; no client-facing commercial proposal | **Missing** |
| Won / lost | Opportunity status `won` / `lost` (with lost reason only via the client transition) | Partial |
| Customer status | No field or entity marks a company as a customer after a win | **Missing** |
| Onboarding / success / renewal / support | `activities` and communications could carry notes; no case, onboarding or renewal entity | **Missing** |

A company never becomes "a customer" in the data model: the only outcome of a won opportunity is `opportunities.status = 'won'`. Any customer-success screen would have to infer it.

## 2. Target lifecycle and ownership

```mermaid
flowchart TD
  A[Lead: Company + source] --> B[Qualified: stage + prospect view]
  B --> C[First contact: activity/comms]
  C --> D[Opportunity: value, stage, probability]
  D --> E[Commercial proposal: versioned, approved]
  E --> F{Client decision}
  F -->|Won| G[Customer: onboarding]
  F -->|Lost| H[Closed lost with reason]
  G --> I[Active customer / success]
  I --> J[Renewal or expansion]
  J --> D
  I --> K[Support case]
  K --> I
  H --> L[Revisit later]
```

| Step | Owning context | Canonical entity (now) | Proposed entity (only if proven) |
|---|---|---|---|
| Lead / company | C2 CRM Core | `companies` | None: a lead is a company role, not a second table |
| Qualification | C2 | `pipeline_stages`, prospect actions | None |
| Assignment | C1 + C2 | None | Membership/assignment (blocked by D-002) |
| Engagement | C3 Comms | `activities`, `comms_*` | None |
| Opportunity | C2 | `opportunities` | None |
| Proposal | C11 Solutions & Commercial | None | `commercial_proposals` (+ versions) |
| Customer status | C2 | None | A lifecycle status on the company or client relationship, decided after audit |
| Onboarding | C13 candidate | None | Only if activities/comms are proven insufficient |
| Success / renewal | C13 candidate | None | Renewal record only if a real workflow needs it |
| Support | C13 candidate | None | Support case only if channels/comms are insufficient |

## 3. Decisions this model records

1. **A lead is not a new entity.** A company in an early stage is a lead; creating a `leads` table would duplicate companies (the same rule that keeps Client from being a second company table).
2. **A customer is a lifecycle role.** Until a distinct lifecycle or permission requirement is proven, customer status belongs on the company relationship, not a duplicate organization record.
3. **Client Success stays a candidate.** It is justified only when a concrete workflow (onboarding steps, SLA-bound support, renewals) cannot be expressed with companies, contacts, activities and communications.
4. **Opportunity status remains the sales outcome.** It is not the customer lifecycle status, and `won` must not be the only customer marker forever.
5. **Proposal is its own aggregate.** The assistant proposal is internal; the commercial proposal is versioned, approved and client-facing.

## 4. State machines

### Opportunity (existing columns)

```
open --> won
open --> lost        (lost_reason required by the client transition; not by the DB)
open --> deferred    (deferred_until required by the client transition)
deferred --> open
```

Divergence to close: the server prospect path sets `open` for a deferred stage and does not require a lost reason (UBP-019).

### Customer relationship (proposed, not implemented)

```
prospect --> qualified --> customer --> churned
                 |             |
                 +--> lost     +--> renewed
```

No column exists for this; the design must decide whether it is a company field, a separate relationship row, or derived from opportunities. That decision needs the customer-success requirements first.

## 5. Acceptance criteria for the next implementation

- One owner for stage changes (company and opportunity stay consistent; audit written).
- A won opportunity produces exactly one customer-status transition (idempotent).
- A lost opportunity requires a reason at the API, not only in the UI.
- Assignment and approvals wait for the membership/role model.
- Every new lifecycle entity has workspace scope, a claim/idempotency rule for its transitions, and negative tests.
