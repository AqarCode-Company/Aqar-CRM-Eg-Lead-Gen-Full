# Commercial platform delivery tracker

This tracker extends the existing execution backlog with the commercial lifecycle. It records
implementation evidence from the source tree. A proposed capability remains open until its
persistence, interface and tests are demonstrated together.

## Ownership and data flow

| Producer | Consumer | Existing source of truth |
| --- | --- | --- |
| CRM company and market | Market Research, Commercial Hub | `crm.companies`, `crm.sectors`, `crm.company_pains` |
| Market Research | Solution Studio, Commercial Hub | `crm.market_systems`, `crm.market_pains`, `crm.price_packages`, `crm.price_promotions` |
| Commercial Hub | CRM & Sales, Delivery & Success | `crm.commercial_proposals`, the published website price list, proposal revision and opportunity links |
| Solution Studio | Commercial Hub, Delivery & Success | Solution briefs, versions, features and delivery blueprints |
| Delivery & Success | CRM & Sales | `crm.delivery_projects`, milestones, deliverables and opportunity links |

The proposal quote is a historical snapshot. A linked opportunity identifies the sale; a company
alone does not. Delivery does not infer a proposal when multiple candidates share the preferred
status. Migration `0064` leaves existing proposals unlinked for explicit selection.

## Phases

| Phase | Capability | Status and evidence | Dependencies / remaining work |
| --- | --- | --- | --- |
| 0 | Architecture and ownership | Partial. See domain ownership matrix, schema inventory and this map. | Complete a per-industry field and cross-app contract inventory before new schemas. |
| 1 | Price list, packages and offers | Existing. `website-pricing`, `marketPricing.ts`, `commercialProposals.ts`. | General service units, currency support and configurable pricing rules remain open. |
| 1 | Client needs and recommendation | Implemented for explicitly linked functions and integrations. `0065` stores the profile; the composer explains links to current published services and requires a choice for conflicting plans. | General pricing models and automatic discovery of missing links remain open. |
| 1 | Proposal to opportunity and delivery | Implemented in `0064` and the proposal and delivery screens. PostgreSQL integration tests cover multiple candidates. | Existing proposals need explicit linking; verify the migration ledger before deployment. |
| 2 | Coupons and partners | Partial. `0066` records promotion usage at issuance. `0067` snapshots partner agreements. `0068` records collections and refunds. `0073` reserves, approves and records partner settlements. | Provider reconciliation and independent approval roles remain open. Manual entries do not verify or transfer funds. |
| 3 | Documents and scope | `0069` adds internal printable invoice and receipt snapshots. `0070` records agreed contracts, internal change approval and manually recorded client decisions, preserving each approved version. | Electronic signatures, contract print templates and billing of approved changes remain open. |
| 4 | Financial operations | Partial. `0068` records manual net allocations and refunds. `0069` issues internal documents. `0074` records fixed installment terms and `0075` stores allocations. | Official tax invoices, provider reconciliation and payment integration remain open. ETA requires official specifications and credentials. |
| 5 | Commercial intelligence | Partial. `0072` records project costs and reversals. `0076` lists current contracts within their recorded renewal window. The proposal screen suggests explicitly linked, published add-ons. `0077` records recurring terms and `0078` records internal invoices and manual collections. `0079` classifies project costs. | Accounting profitability and provider reconciliation remain open. |
| 6 | Cross-app acceptance | Partial. Focused proposal and delivery integration tests exist. | Complete the requested business journeys, browser checks and deployment evidence after dependent phases. |

## Acceptance and release sequence

1. Establish profile and requirement ownership, then connect recommendation reasons to explicit
   capabilities and published prices. Avoid automatically choosing a more expensive plan.
2. Model coupon redemption and partner attribution separately. Derive commissions from eligible
   collected amounts, including adjustments for refunds.
3. Record agreed contract versions and scope approvals. Link approved change amounts to separate
   billing documents when change billing is implemented.
4. Implement payment allocations and refunds with transactional reconciliation before profitability.
5. Run the requested hostel, referral, scope change, refund and multilingual document journeys
   against disposable data. Publish evidence per exact commit.

No production migration, financial transaction or official tax submission is implied by this tracker.

## Manual collection policy

Collection entries allocate externally confirmed amounts excluding tax to an accepted EGP
proposal's one-time total. Recurring charges and tax are outside this ledger. Refunds reduce
the net allocation and its calculated commission. A reference identifies one entry per workspace.
Proposals with collection history or issued internal documents cannot be replaced by a revision.
Record a separate scope change when that is required. Commission is rounded once on the cumulative
net amount in piasters. Internal invoice and receipt snapshots exclude tax and do not constitute
official electronic tax documents. These records do not confirm provider transactions or authorize payouts.

## Contract decisions

An agreed contract is recorded against an accepted EGP proposal using an operator-entered
client acceptance reference. Changes require internal approval before recording client approval.
An approval creates a new version and retains earlier versions. Concurrent requests based on an
older version cannot be approved after another change takes effect. Contract changes do not
rewrite issued invoices or increase the collection limit on the original proposal.

## Project cost and cash contribution data flow

| Producer and source of truth | Consumer and lifecycle |
| --- | --- |
| Delivery & Success records confirmed EGP costs in `crm.delivery_project_costs`. A correction adds a full reversal referencing the original entry. | The project detail shows the ledger and recorded costs. References are unique within a workspace and a cost can be reversed once. |
| CRM & Sales links the delivery project and commercial proposal to the same opportunity. | The profitability query attributes revenue only when exactly one accepted EGP proposal matches. An absent or ambiguous link leaves contribution unavailable. Relinking changes the current report. |
| Commercial Hub records collections and refunds in `crm.proposal_collection_entries` and snapshots partner commission in `crm.proposal_partner_attributions`. | Both the project and proposal collection views read the same report. Cash contribution equals net collections less recorded costs and calculated commission. |

This is an operational cash measure in EGP, including recorded recurring collections and excluding tax.
Commission applies to the original proposal ledger only. It is not accrual profit or a provider balance.
Costs and collections are operator-confirmed. No payment is initiated. Missing costs, recurring
commission policy, provider reconciliation and exchange rates require separate work.

Project cost categories are recorded with each entry. Reversals inherit the original category.
Existing records remain uncategorized. Category totals include reversals and reconcile to recorded costs.

## Partner settlement data flow

| Producer and source of truth | Consumer and lifecycle |
| --- | --- |
| Commercial Hub snapshots the partner and rate in `crm.proposal_partner_attributions` at issuance. | Collection and refund entries in `crm.proposal_collection_entries` determine earned commission, rounded per proposal. |
| `crm.partner_settlements` reserves available commission on request. Review approves or rejects the request. | The settlement panel displays earned, reserved, paid and available amounts. A confirmed external payment changes an approved request to paid and enables its printable statement. |
| A later refund reduces earned commission. | A negative available balance blocks new requests and approval. Rejection releases a reservation. An externally confirmed payment can still be recorded against an approved request to preserve the actual history. |

Collection writes and settlement transitions lock the same partner row. Statements retain the
partner name and payment reference. The current workspace identity can perform each step, so
independent approval requires a future membership and role model. No transfer is initiated here.

## Installment data flow

| Producer and source of truth | Consumer and lifecycle |
| --- | --- |
| Commercial Hub records agreed dates and amounts in `crm.proposal_installments` against an accepted EGP proposal. | Terms must sum to the original tax-exclusive total and are immutable after saving. Recording and collection serialize on the proposal row. |
| The existing collection ledger records confirmed collections and refunds against the original proposal. | The operator can select a term or use automatic allocation. Automatic collections fund the earliest outstanding terms and refunds reopen the latest funded terms. The proposal screen shows outstanding amounts. |
| Delivery and partner reporting continue to use the collection ledger. | Change invoices remain separate. Installments do not create additional invoices, transfer funds or change commission calculations. |

`0075` stores allocations per entry and term. Earlier entries retain their original history and are
projected as an oldest-first opening balance. The server locks the proposal before checking balances.
A deferred database check rejects older writers that omit allocations for scheduled proposals.
Deploy the updated API with this migration before accepting scheduled collections. Amendments to
agreed schedules, reminders and provider reconciliation remain open.

## Renewal recommendations data flow

Commercial Hub records a renewal date and lead time for the current agreed contract version in
`crm.contract_renewal_dates`. The recommendations panel reads accepted proposals and active contracts
in the same workspace, using the workspace's local calendar date. It includes overdue dates and
links to the owning proposal. A new agreed version requires a new renewal date. Recommendations
do not renew contracts, send messages or create sales opportunities automatically.

## Additional service suggestions

CRM owns the company profile and its explicit requirement-to-system links. Market Research owns
the active systems and their service links. Commercial Hub reads those links and the current
published price list, excluding add-ons on accepted proposals for the same workspace and company.
The seller can open a new draft with the selected add-on and review its price before saving.
The original proposal and contract remain unchanged. Accepted proposals are the available evidence
of inclusion, and do not establish current service entitlements or subscription status.

## Recurring service terms

Commercial Hub records agreed monthly or yearly EGP maintenance terms against the current
contract version in `crm.contract_recurring_terms`. A start date is inclusive and an optional
end date is exclusive. Terms are immutable through the API. A new agreed contract version needs
its own terms. The report sums the monthly equivalent of currently effective terms, rounding each
yearly amount to the nearest piaster. It does not represent collected revenue, issue invoices,
renew contracts or initiate charges. Provider reconciliation remains open.

## Recurring invoice data flow

Commercial Hub issues complete due periods from the agreed terms into `crm.recurring_invoices`.
Periods are issued in order and cannot overlap invoices from earlier contract versions. An incomplete
final period requires a separately agreed adjustment. `crm.recurring_invoice_entries` records
externally confirmed collections and refunds with reference deduplication and balance checks.
These internal invoices and entries remain separate from the original proposal ledger and its
commission and profitability reports. They do not initiate payments or submit tax documents.

## Reviewed plan selection

CRM owns the company requirements and their reviewed system links. Market Research owns
the system-to-service links. Commercial Hub displays published plans in order of the number
of explicitly linked requirements and lets the seller choose when links point to multiple
plans. The count does not establish coverage of unlinked requirements. Selecting a plan
changes the draft form only. The seller reviews and saves the proposal through the existing
pricing validation. Industry-wide inferred coverage and plan feature limits remain open.

## Catalogue selection validation

Commercial Hub submits the selected plan and add-ons with its quote. The API checks that
the quote identifies those same records and uses the published add-on billing units.
This prevents a recurring item from being presented as a one-time charge. Existing
issued snapshots remain unchanged.

## Add-on selection rules

The published website catalog owns directed requirements and exclusions in
`crm.website_addon_selection_rules`. Pricing administrators edit rules alongside
the add-on version and history. Commercial Hub and the website quote builder
show missing requirements and conflicting selections. The proposal API checks
the current rules in the same transaction as the save. Existing issued snapshots
remain unchanged. Rules currently cover website add-ons. General service and
plan dependencies remain open. Deploy the migration and API together before
configuring rules, since older API instances do not enforce them.

## Cross-application browser acceptance

`e2e/next/specs/commercial-platform.journey.e2e.mjs` exercises CRM and Commercial Hub
with the same isolated workspace. It records a reviewed requirement-to-system link in CRM,
opens a proposal for that company, applies the published plan suggestion and reads the saved
draft from PostgreSQL. The test uses a disposable market-system fixture and removes it afterward.
Other commercial journeys and provider integrations remain separate acceptance work.
