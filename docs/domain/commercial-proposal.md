# Commercial Proposal aggregate

**Decision date:** 2026-12-24. **Storage:** `crm.commercial_proposals` (migration `0042`).

A Commercial Proposal is the priced offer a client receives: a tier, its add-ons, an optional
attributed discount, a total, a validity window, and a number once it is issued.

## What it is not

- Not `crm.website_pricing_plans` / `crm.website_pricing_addons`. Those are the published price list
  every quote is priced from; a proposal is a snapshot taken from it, and keeps the figures it was
  issued at when the list changes.
- Not an assistant proposal (`api/_lib/assistant*`). That is an internal AI change suggestion applied
  to the workspace; it is never sent to a client and carries no price.

## Lifecycle

`draft` → `issued` (a reference is assigned, and a predecessor revision becomes `superseded`) →
`accepted` | `declined` (a decline must say why). `revise` creates the next draft version, pointing at
the proposal it replaces; the original keeps its own status until the revision is issued. Two drafts may be started from
the same proposal, because a draft can be abandoned and there is no delete; what cannot happen is
two successors. Issuing a revision supersedes its predecessor in the same transaction, and the
second issue of a competing revision is refused (`409 revision_conflict`).

## What the server enforces

- The tier and every add-on exist on the published price list, and each priced line matches the price
  published now. A tab holding yesterday's price is refused with `price_changed` rather than saved.
- The lines add up to the subtotal, and the total is the subtotal minus the discount.
- A discount carries a value, a reason and the name of whoever gave it.
- Every statement is scoped to the authenticated workspace; another workspace's proposal answers 404.
- Each state change writes a `crm.audit_logs` row in the same transaction as the update.
