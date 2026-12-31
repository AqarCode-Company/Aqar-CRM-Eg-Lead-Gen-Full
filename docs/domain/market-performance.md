# Market performance report

Growth & Operations reads the report from `market-performance`. CRM owns opportunities and their recorded sector, Market Research owns the sector taxonomy, and CRM companies supply the place used by the shared scope selector. Delivery owns the project linked to a won opportunity. Commercial Hub owns accepted proposals and collection entries.

## Data flow

| Producer | Stored relationship | Consumer |
|---|---|---|
| CRM & Sales | `opportunities.sector_id` and `company_id` | Report counts and market/place filters |
| Market Research | `sectors.parent_id` | Market filter includes descendants |
| Delivery & Success | `delivery_projects.opportunity_id`, `selected_proposal_id`, project cost ledger | Project count and contribution |
| Commercial Hub | Accepted proposal linked to the opportunity, collection and recurring invoice entries | Net collections and contribution |

## Definitions

- Each non-deleted opportunity is counted once under its recorded sector. The report covers all time. The place filter uses the linked company's location.
- Win rate is won divided by won plus lost. Open and deferred opportunities are excluded from the denominator. A zero denominator has no rate.
- Project attribution follows the delivery profitability calculation. An explicitly selected proposal retains its scope if later superseded. Without a selection, exactly one accepted EGP proposal must be linked to the project's opportunity. Ambiguous or missing proposals are counted in total projects and excluded from financial totals.
- Net collections include refunds and recurring invoice collections. Contribution subtracts recorded project costs and the commission on the original proposal ledger. Unrecorded costs are excluded and missing commission is treated as zero by the shared profitability calculation.
- Contract value sums the current agreed versions of active contracts for attributed projects. Recurring terms count only contracts whose current version has terms in effect on the workspace's local date. The denominator is contracted projects. The monthly equivalent divides yearly terms by twelve, rounded to the nearest piastre per contract. It is an agreed amount, not collected revenue.

The PostgreSQL integration test covers market and place scope, deleted opportunities, project costs, collections, agreed recurring terms and ambiguous attribution. The report does not yet provide date-range, delivery duration, system adoption, retention or expansion-cohort analytics. These require agreed definitions and recorded lifecycle outcomes.
