---
name: domain-modeling
description: Define this repository's bounded contexts, the context map between them, its ubiquitous language, and the ownership, lifecycle and invariants of each aggregate before proposing a table or a screen.
---
# Domain Modeling

## Purpose and scope

Owns what the product's concepts mean, which context owns each one, how they relate, and what a concept's lifecycle and invariants are. It decides the language a screen, a handler and a column must use. It does not decide where a type lives (`typescript-engineering`), how an app is layered (`application-architecture`), or what a table looks like (`database-schema-design`).

## When to activate

- A new concept, entity or aggregate is proposed.
- Two features describe the same thing with different words, or one word means two things.
- A screen needs data from a context that does not own it.
- A lifecycle, status set or transition is being designed or changed.
- Someone proposes a new table, and ownership has not been settled.

## Current state

`docs/agents/domain.md` records the layout as **single-context, provisional**: one product-level bounded context with modular feature areas, until research proves a subdomain has its own language, lifecycle, policy boundary and change cadence. Read it, and read the domain ownership matrix, before treating any grouping below as an established boundary.

## The contexts this product already contains

These are the real feature areas in `apps/*/features/`, grouped by what they own. The grouping is a working map, not a decision that each one is a separate bounded context.

| Context | Features | Owns |
|---|---|---|
| CRM core | companies, contacts, opportunities, activities | `Company`, `Contact`, `Opportunity`, `PipelineStage`, `Activity` - the canonical relationship records |
| Demand intake | prospects, quick-add, imports | how records enter CRM core, plus import mapping templates; it writes core entities through their owner |
| Market intelligence | competitors | `Competitor`, `EvidenceSource`, and the findings, market needs and pains derived from them |
| Ideation | ideas | `Idea` and its lifecycle, referencing evidence without owning it |
| Go-to-market | campaigns, channels, social | `Campaign`, channel configuration, conversations, templates and published content |
| Commercial surface | websites | website configuration, the quote builder and `website_pricing_*` - pricing configuration, not a client-facing proposal |
| Operations | jobs, matching | background runs and work-matching results |
| Platform | auth, settings, assistant, reports, dashboard, style guide | cross-cutting read models, the assistant and its proposals, API tokens |

## The context map

Read the arrows as "depends on, in language and data, not in code".

- **CRM core is upstream of everything that talks about a company.** A campaign audience, a matching result, a website owner and a report all reference `Company` and `Contact`; none of them declares its own.
- **Market intelligence is upstream of ideation.** An `Idea` cites evidence; it does not become evidence, and `EvidenceSource` keeps its provenance.
- **Ideation is upstream of go-to-market.** A validated idea becomes a campaign target; the campaign does not rewrite the idea.
- **Commercial surface is downstream of CRM core and separate from the assistant.** `website_pricing_*` is pricing configuration and `assistant_proposals` is an internal change proposal. Neither is a client-facing commercial proposal, and no pair may be collapsed.
- **Operations observes and does not own.** A job run and a match result reference the records they touched; they do not become the record.
- **Platform reads across contexts and writes its own.** The assistant reads context to answer and records proposals; reports and the dashboard are read models, never a second source of truth.

## Required investigation

1. Which context is this in, and does it already exist? Search `apps/*/features/`, the ownership matrix and the workflow catalogue before inventing a name.
2. What does the canonical term already mean here? `docs/agents/domain.md` is the vocabulary; a synonym in a new screen is a future contradiction.
3. Who owns the record this one points at? If the answer is "nobody yet", ownership is the decision to make first.
4. What is the lifecycle: which states exist, which transitions are allowed, what is terminal, and what happens to children.
5. What breaks if two contexts write it? Name the second writer if one is proposed; that is usually the point to stop.

## Engineering principles

- **One owner per aggregate.** One context writes; others read through a contract. A shared table with two writers has no owner.
- **The canonical entity stays canonical.** `Company` is the organization, prospect and client record. A parallel `Client` or `Customer` aggregate needs a distinct lifecycle or permission requirement, and none has been established.
- **Distinguish what merely rhymes.** `Opportunity` is not `Idea`; `PipelineStage` is not a reusable workflow stage; `AssistantProposal` is not a commercial proposal; `Competitor` is not `Company`; `EvidenceSource` is not a finding.
- **Provenance is not copied.** A new context references evidence; it does not duplicate it to avoid a join.
- **A lifecycle is data, not prose.** Statuses are a closed set, transitions are conditional and concurrency-safe, and the database enforces what the code claims.
- **A bounded context is a language boundary, not a deployment.** Separation is earned by independent language, lifecycle, policy and change cadence. An app split is a different decision, with its own criteria in `application-architecture`.

## Implementation guidelines

**Naming a concept.** Use the vocabulary in `docs/agents/domain.md`. If a genuinely new term is needed, add it there in the same change that introduces it, in both languages where the UI shows it.

**Defining an aggregate.** Write down the owner, identity, lifecycle and transitions, the invariants, what may reference it, and what happens on delete. If the write-up cannot be finished, the concept is not ready for a table.

**Cross-context data.** Read through the owning context's contract. Write through a command the owner exposes. Never write another context's tables, and never join across contexts in a way that makes one context's schema part of another's contract.

**New tables.** Ownership, lifecycle, authorization and migration review come before DDL. `database-schema-design` owns the shape; this skill owns whether the concept exists at all.

**When a context separates.** Only when the language, lifecycle, policy boundary and change cadence are genuinely independent, and the split is recorded through `decision-records`. A feature folder is not a context.

**Recording a decision.** Use `decision-records` for anything resolved about ownership, lifecycle or a boundary. Vocabulary definitions belong in `docs/agents/domain.md`.

### A vocabulary entry

`docs/agents/domain.md` is the vocabulary. A new or newly resolved term is added there in the same change that introduces it, in this shape:

```md
### <Term>

- **Means:** <one sentence a screen, a handler and a column would all accept>.
- **Owner:** <the context that writes it>.
- **Not:** <the near-synonyms it is not, and why>.
- **Lives in:** `<table>`, `<type>`, `<route>`.
- **Decided:** <D-0NN, or the PR that settled it>.
```

The "Not" line is what stops the next synonym. A term with no "Not" line has been named, not defined.

### An aggregate definition

Written before the table, the handler and the screen. `docs/domain/idea-aggregate.md` is the worked example; copy its shape.

```md
### <Aggregate>

- **Owner:** <one context>; no second writer.
- **Identity:** <the key, and what makes it unique inside a workspace>.
- **States:** <the closed set>.
- **Transitions:** <from -> to, the condition, who may do it>.
- **Invariants:** <what must hold in every row, and where it is enforced: constraint, trigger, guard>.
- **May be referenced by:** <the contexts, and the key each holds>.
- **On delete:** <soft, cascading, refused, retained - and the lifecycle policy that applies>.
- **Authorization:** <who may read and write it, and the check that enforces it>.
```

A section that cannot be filled is the reason the table does not exist yet.

### The commands

```bash
rg -o -i "create table (if not exists )?crm\.[a-z_]+" db/migrations | sed 's/.*crm\.//' | sort -u   # 92 declarations at 64f5087
DATABASE_URL="..." pnpm run check:db-schema    # live columns against apps/growth-operations/features/crm/types.ts
rg -n "<Term>" src api packages docs           # the rename sweep
pnpm run check:db-counts                       # when the write-up states a count
```

The first command lists what the migration chain declares, which is not what the database has: a table created and later dropped still appears. The live set is what `check:db-schema` reads. Say which one you used.

### Pass or fail

Pass when the aggregate's table appears in the command output; every state in the closed set has a constraint or a guard behind it; every transition has a test for allowed, refused and concurrent; and the term resolves in `docs/agents/domain.md` with an owner and a "Not" line.

Fail when there is a second writer, a `status: string` with no closed set, a table with no owner, a synonym left in place, or a vocabulary entry that only names the term.

## Anti-patterns

- A second client or customer entity because a screen wanted a shorter name.
- A `status: string` column with no closed set behind it.
- Two features writing the same aggregate from different code paths.
- A read model promoted to a source of truth because it was convenient.
- Copying evidence rows into a new domain to avoid a join.
- Treating a feature folder as a bounded context.
- Collapsing `website_pricing_*`, `assistant_proposals` and a client-facing proposal into one concept.
- Adding a table first and naming the concept afterwards.

## Security considerations

- Ownership is a security boundary: the context that owns a record is the one that authorizes access to it. Two owners means two authorization answers.
- Workspace identity is derived on the server from the verified token, never from a client field or a route segment (`tenant-boundaries`).
- A concept that spans workspaces - a shared catalogue, a global competitor, a public page - is a decision with a privacy consequence; record it rather than assuming it.
- Deletion and retention are part of the lifecycle, not an afterthought; a raw `delete` is not a deletion path.

## Testing and validation

- A new aggregate gets a database test that seeds it through the real path and proves its invariants, including the negative case for a foreign workspace.
- A lifecycle change gets a transition test: allowed, refused, and concurrent.
- A cross-context read gets a test that fails if the contract drifts from the owning context's shape.
- A rename gets a search for the old term across code, docs and UI strings, and the old term is removed rather than left as an alias.

## Definition of done

- The context is named, the owner of each aggregate is stated, and no second writer exists.
- The vocabulary matches `docs/agents/domain.md`, and any new term was added there.
- Lifecycle, transitions, invariants and delete behaviour are written down and enforced where the data lives.
- Cross-context access is through a contract or a command, not a table.
- A new table passed the ownership, lifecycle, authorization and migration review first, and a resolved decision is recorded through `decision-records`.

## Related skills

`application-architecture` for layering, `database-schema-design` for the table, `tenant-boundaries` for isolation, `decision-records` for the resolved choice, `typescript-engineering` for where the type lives.
