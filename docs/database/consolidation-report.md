# Database Documentation Consolidation

- **Status:** Phase 4 deliverable, verified at `main` = `f0e2baf`.
- **Rule followed:** nothing was deleted. Every consolidation either corrected a verified stale claim in place or marked an older document historical with a pointer to its replacement. The mission's prohibition on deleting migrations, scripts, fixtures and operational configuration was never in question.

## 1. What changed

| File | Before | After | Why |
| --- | --- | --- | --- |
| `README.md` | `0000`-`0024` in two places | `0000`-`0030` | Verified against the tree: 31 up migrations |
| `docs/README.md` | "25 versioned migrations (`0000`-`0024`)" | "31 versioned migrations (`0000`-`0030`)" | Same |
| `docs/architecture/migration-compatibility-strategy.md` | "`0000` through `0024` are present" | `0000`-`0030`, with a pointer to the verified counts and the register | Same |
| `docs/database/migration-object-inventory.md` | Presented as the inventory, stopping at `0027` | Header marking it **historical**, pointing at `schema-inventory.md` | It was a competing inventory, and it is no longer current |
| `docs/database/relational-ownership-and-integrity-map.md` | Scope `0000`-`0024`, "78 tables", gaps that `0025`-`0030` have since closed | A scope note at the top stating the drift and pointing at the current sources; **the findings are preserved as written** | It is the record of why the write path and the keys look as they do. Rewriting it would lose that |
| `docs/database/schema-inventory.md` | Did not exist | New: the canonical inventory, generated from a replay of the full chain | One inventory, not two |

## 2. Before/after map of the canonical set

| Question | Before Phase 4 | After Phase 4 |
| --- | --- | --- |
| What tables and columns exist? | Two answers: a partial snapshot (`db/schema.sql`), a stale object inventory, and a document saying 78 tables | `schema-inventory.md` (generated), with `discovery.md` for the profile |
| What is the migration range? | Three documents said `0024`, one said `0030` | All say `0030` |
| Which relationships are enforced? | The integrity map (stale counts) and the security document (current) | The integrity map keeps the findings with a scope note; `WRITE_RELATIONSHIPS` and the audit script are named as current enforcement |
| What is the database architecture? | Spread across the architecture overview, the ownership matrix and two security documents | `architecture-map.md` (verified) as the single map, pointing at each source |
| What should an agent load? | The catalog, `AGENTS.md`, and a thin `neon-postgres` | The primary skill's routing matrix, the catalog, `AGENTS.md`'s mandatory policy and the generated index |

## 3. Register status after consolidation

| Status | Count | Note |
| --- | --- | --- |
| CANONICAL | 26 | Includes the four Phase 0/1 documents, the generated inventory and the corrected strategy |
| REFERENCE | 17 | Unchanged |
| HISTORICAL | 8 | The object inventory joined the archive set with a pointer, not a deletion |
| NEEDS_VERIFICATION | 0 | The integrity map moved to CANONICAL-with-scope-note once its drift was stated in the file itself |
| OUTDATED | 0 | Resolved by the historical marking |
| CONFLICTING | 0 | The three range conflicts are corrected |
| DUPLICATE | 0 | The two inventories became one canonical and one historical |
| OBSOLETE | 0 | Nothing was deleted |

## 4. Link check

`node scripts/check-docs.mjs` reports one failure at the time of writing: `CONTRIBUTING.md: empty markdown file`. That file was created empty by commit `9beabc6` outside this programme and is not a database document. It is reported, not touched: filling in someone else's file would guess at its purpose. Every link added or changed by this programme resolves.

## 5. What was deliberately not consolidated

- `docs/security/*`: ten documents that each record a specific remediation with its evidence. They overlap in subject, not in content, and merging them would lose the audit trail.
- `docs/database/relational-ownership-and-integrity-map.md` beyond the scope note. A full refresh means re-deriving every relationship claim against `0030`, which is a review of the schema rather than a documentation edit; `schema-inventory.md` and the audit script now carry the current numbers, so the risk of a stale claim leading an agent astray is contained.
- The feature documents (`docs/architecture/ai-assistant.md`, `docs/architecture/channel-sync.md`, `docs/architecture/social-media-service.md`, `docs/domain/website-pricing.md`, `docs/domain/competitor-*.md`). They describe behaviour, not schema, and each is the only source for its module.
