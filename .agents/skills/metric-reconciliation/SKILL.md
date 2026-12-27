---
name: metric-reconciliation
description: Explain why two screens, an export or a sheet show different numbers for the same thing, account for every record of the difference, and leave one definition with a test that holds it.
---
# Metric Reconciliation

## Purpose and scope

Owns the case where the same figure has two values: a card and a list, two applications, a report and its export, the database and an owner's sheet. It ends with a named cause for every record of the gap and one definition both sides use. It does not own where a rule is written down ([business rules](../../../docs/domain/business-rules-catalogue.md)), how a query is made fast (`database-performance`), or a slow or stale read (`observability`).

## When to activate

- "This page says 961 and that one says 969."
- An import, a merge or a seed is about to be reported with a total.
- A new screen counts something another application already counts.

## Required investigation

1. Write both figures with the same six fields before touching a query: the exact label, what one unit is, the period with its time zone, the filters, the unit, and when it was read.
2. If the six fields differ, that is the finding. Most gaps end here.
3. Find the statement behind each figure, starting from the screen's API action. Read it. Do not guess it from the label.
4. Name the owner: the application whose record it is, by the [ownership matrix](../../../docs/architecture/domain-ownership-matrix.md).

## Engineering principles

- **The gap is a list of records, not a number.** Name the ids that are on one side only. A count explains nothing.
- **Every record has one reason.** The reasons add up to the gap exactly. A remainder is called unexplained, never "rounding".
- **The owner defines, the rest read.** Fix the reader. Never move the correct figure to match the wrong one.
- **Two definitions may both be right.** Then they need two labels, not one number.

## Implementation guidelines

### The usual causes here

| Cause | How it shows |
| --- | --- |
| Deleted or demo rows | One side filters `is_deleted` or `is_demo` and the other does not |
| The chosen market and place | One screen follows the header and the other does not (`scopeClauses` in `api/_lib/scope.ts`) |
| No place recorded | A record with no governorate is in the total and in none of the parts |
| A page counted as the whole | The figure is the length of the loaded page |
| A join that repeats | Two contacts make one company two |
| The day boundary | A stamp in UTC against a day in Cairo |
| A stored counter | A column that was written once and never again |
| Different units | Rooms against hotels, attempts against clients contacted |

### Build the bridge

Start from one figure and reach the other, one cause a line, each with its count and the query or ids that prove it. Compare two sets with `except` in both directions rather than comparing two counts: equal totals can hide different records.

```sql
select id from crm.companies where workspace_id = $1 and is_deleted = false
except
select id from crm.companies where workspace_id = $1 and is_deleted = false and governorate_id is not null;
```

Run it on a disposable copy or read-only. A reconciliation writes nothing.

### Leave one definition

Put the shared condition in one exported place that both statements use, as `CONTACTED` in `api/_lib/prospects.ts` does for coverage. Add the rule to the business rules with its test. Correct the label when the two figures were meant to differ.

## Anti-patterns

- Asking which number is right before writing the six fields.
- Editing the smaller figure until they agree.
- Comparing percentages before counts.
- Copying the condition into the second query, which is how they came apart.
- "About the same" as a result.

## Security considerations

- Every statement carries the workspace. A gap that comes from another workspace's rows is a `tenant-boundaries` incident first and a wrong figure second.
- Report ids and counts, not client names or phones, outside the product.
- Production is read only with the owner's approval, and never copied to explain a figure.

## Testing and validation

- The causes sum to the gap, checked by arithmetic and written in the report.
- One integration test seeds a record for each cause and asks both screens for the figure.
- The test fails when the shared condition is removed from either side.

## Definition of done

- Every record of the difference has a cause with its proof, or is listed as unexplained with what would settle it.
- Both screens use one definition, or carry two labels.
- The rule and its test are in the tree.

## Related skills

`neon-postgres` before any statement, `database-testing` for the test, `domain-modeling` for who owns the figure, `tenant-boundaries` for rows that should not be there, `market-research` for totals in a study.
