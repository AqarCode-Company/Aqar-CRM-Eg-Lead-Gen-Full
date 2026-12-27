# Competitor management and competitive intelligence

The module records the competitors AqarCode sells against in the Egyptian hotel market, keeps what
they offer beside the CRM's own pipeline, and turns the market research into findings a person has
to approve before anything reaches an opportunity.

Competitors are **not** CRM companies. They live in their own tables and reach `crm.companies` only
through `crm.competitor_company_links`, one row per relationship a person recorded.

## Data model

Thirteen tables, all additive, all scoped by `workspace_id`:

| table | what it holds |
| --- | --- |
| `competitors` | one row per competitor, Arabic and English name, normalised name, type, classification, status, city, website, last verified |
| `competitor_services` | what the competitor sells, its delivery and pricing model, and a capability flag per capability: `{state, note, label}` |
| `competitor_market_presence` | the segments it serves, per country/governorate/city/area |
| `competitor_digital_presence` | website status, booking engine, payment, guest portal, app, channel manager, social |
| `competitor_tech_claims` | a claim with its source URL, because a claim without a source is not evidence |
| `competitor_pricing_observations` | a price as the sheet wrote it, with parsed numbers only where the sheet states them |
| `competitor_reviews` | left empty: the workbook carries no reviews, and inventing them would be fabrication |
| `evidence_sources` | named that way because `crm.sources` already means lead sources |
| `competitor_evidence_links` | which evidence supports which record |
| `competitor_company_links` | the explicit relationship to a CRM company (`built_website`, and any other type recorded by hand) |
| `market_needs` | what the market asks for, with the quote, who covers it today and the gap |
| `market_pains` | the complaints in the customer's words, with the cost and our answer |
| `competitor_findings` | a suggestion with its reasoning, confidence, review state and the opportunity it produced |

The capability flag keeps three things: the machine `state` (`yes`/`partial`/`no`/`unknown`), the
`note` the sheet put in brackets, and the Arabic `label` captured at import. The screen shows the
label, so renaming a capability never needs a re-import.

## Import

The workbook is the source of truth, read through the repo's own analyser
(`apps/market-research/features/competitors/competitorImport.ts`), never by hand:

- headers are mapped by `suggestCompetitorColumnMapping`;
- prices stay prose in `raw_text`; numbers are parsed only where the sheet states them;
- a capability cell is tri-state plus note: `عربون فقط` is partial, `غير معلن` is unknown, not no;
- a name that already exists is reported for review, never merged;
- a linked cell gives its address a column of its own, `<header> (رابط)`, because the cell itself holds only the title. A source with no web address leaves the website empty and keeps its words in the notes;
- `findEmptyMappedFields` fails an import whose mapped column came back empty on every row, because
  a whole column that is empty is a mapping bug, not a fact about the market.

## Screens

`/competitors` holds the module: directory, overview, import centre, compare, market intelligence,
insights, module settings. A competitor record carries services and pricing, market presence,
digital presence and claims, verified sources, findings and the companies it built for. A company
record carries "الشركة المنفذة للموقع": the competitor that built its website, with an inline create
when the builder is not on the list.

## Findings: detection, review, conversion

Detection (`apps/market-research/features/competitors/competitorFindings.ts`) reads what the database holds and applies three rules,
each written out:

1. **Uncovered need** — a `market_needs` row still open, with a written gap, whose "covered by"
   column names none of the competitors on record. Confidence is high when the sheet says outright
   that nobody covers it, medium otherwise.
2. **Thin capability** — a capability that at most two competitors offer, counted from the stored
   flags. High when nobody offers it, medium when one or two do.
3. **Costly pain** — a `market_pains` row that states a cost and repeats at least twice. High at
   three or more.

Every finding lands as `new`. The states are `new → reviewing → approved | rejected`, and
`approved → converted`. **Only an approved finding offers conversion**, and conversion is a press,
never a job: there is no scheduled detection, no conversion on import, and no automatic write to
`crm.opportunities`.

Conversion calls the same `createOpportunity` the CRM uses for a hand-typed opportunity, then records
`converted_opportunity_id` on the finding and an audit row. A rejected finding keeps its signature,
so the next detection run does not re-create it.

## Verification (2026-12-17, live database)

- 26 competitors, 26 services, 26 pricing observations, 68 evidence sources, 26 evidence links,
  13 market needs, 12 market pains imported from the workbook. No row skipped, no duplicate.
- CRM tables unchanged across every step: companies 1755, opportunities 1755, contacts 1583,
  import_rows 1816, import_batches 2.
- The four read actions executed against the live database: overview, detail, compare, insights.
- Detection over the live data produced 13 findings (3 gaps, 9 pains, 1 capability opportunity),
  7 high confidence and 6 medium.
- Conversion tested on a real company (3 Pyramids View Inn.): the opportunity was created, the
  finding marked converted with its id, the company stage updated, and all three were then removed
  and re-verified — opportunities back to 1755, finding back to approved with no link.

## Known gaps

- A competitor import does not create an `import_batches` row. The app's own import path should own
  that, and a second batch writer was deliberately not written.
- `competitor_services.category` stays null: the workbook has no classification column. The row was
  removed from the screen rather than left as a field with no source.
- The Vercel deployment is blocked by the account's build-rate limit, so the module is committed and
  verified locally and against the live database but not yet live at the production URL.

## ERD

```mermaid
erDiagram
  workspaces ||--o{ competitors : scopes
  competitors ||--o{ competitor_services : offers
  competitors ||--o{ competitor_market_presence : present_in
  competitors ||--o| competitor_digital_presence : has
  competitors ||--o{ competitor_tech_claims : claims
  competitors ||--o{ competitor_reviews : reviewed_by
  competitor_services ||--o{ competitor_pricing_observations : priced_by
  competitors ||--o{ competitor_company_links : linked_to
  companies ||--o{ competitor_company_links : linked_from
  competitors ||--o{ competitor_evidence_links : supported_by
  evidence_sources ||--o{ competitor_evidence_links : supports
  evidence_sources ||--o{ market_needs : evidences
  evidence_sources ||--o{ market_pains : evidences
  competitors ||--o{ competitor_findings : produces
  competitor_findings ||--o| opportunities : converted_into
```

`competitor_company_links` is the only edge between the competitor tables and the CRM's
`companies`; `competitor_findings.converted_opportunity_id` is a recorded reference rather than a
foreign key, so deleting an opportunity never destroys the history of the finding that produced it.
