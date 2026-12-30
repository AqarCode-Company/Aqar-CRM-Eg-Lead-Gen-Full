# Commercial Proposal aggregate

**Decision date:** 2026-12-24. **Storage:** `crm.commercial_proposals` (migration `0042`).

Migration `0064` adds an optional link to the opportunity the proposal prices. The opportunity
must belong to the proposal's company. Existing proposals remain unlinked until explicitly selected.
Revisions inherit the link. Delivery reads proposals for the project's opportunity, preferring an
accepted proposal over an issued one. If multiple proposals share the preferred status, delivery
shows an ambiguity and does not infer a scope.

A Commercial Proposal is the priced offer a client receives: a tier, its add-ons, an optional
attributed discount, a total, a validity window, and a number once it is issued.

The workspace commercial catalog also supports native products, services and packages (0082),
with project, monthly or yearly prices. A proposal can select these entries instead of website
tiers. `crm.commercial_proposal_catalog_lines` retains ordered references to the catalog records,
while the proposal retains the issued price and label snapshot. Revisions copy the references.
Website pricing and market promotions remain a separate pricing path. Internal sign-off is required
before issue and currently records the workspace owner, who may also have prepared the draft.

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

## The client's link

Migration `0055`, `crm.commercial_proposal_links`, decision D-016. The owner makes a link on an issued
proposal and sends it; the client opens `/offer` in the Commercial Hub, reads the document, and accepts
it or declines it with a reason, under a name they type. That name is stored in
`decided_by_client_name` and in the audit row. It is what the person typed, not a verified identity.

- One link per proposal is live. A new one revokes the previous one, and the owner can revoke it at any
  time. It ends with the last day of the validity, in the workspace's time zone.
- The secret is shown once and only its SHA-256 is stored. It sits after `#` in the address, so it is
  not in a server log or a referrer.
- After a decision the link still opens and shows the outcome, until it ends.
- The client does not see the reason for a discount, who gave it, the internal approval, or anything
  that identifies the workspace account. The list is `clientView` in `api/_lib/commercialProposalLinks.ts`.
- The owner can still record a decision themselves; then no client name is stored.

## Templates

`crm.commercial_proposal_templates` keeps a named choice of tier, add-ons, extra pages and language, and
no price. Using one fills the new-proposal form, which is priced from the list published that day. An
add-on that has left the list is dropped, and the screen says so. Saving under the same name replaces it.
