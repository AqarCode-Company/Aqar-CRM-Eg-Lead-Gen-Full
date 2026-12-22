---
name: data-lifecycle-and-privacy
description: Decide and execute retention, deletion and personal-data handling in Aqar CRM - the column-level inventory, the per-table period with its reason, the ordered deletion that reaches derived columns, audit rows, objects and the identity provider, and the procedure for a restored backup that brings deleted rows back.
---
# Data lifecycle and privacy

## Purpose and scope

Owns how long data lives, what a deletion request actually reaches, which columns hold personal data,
and what happens to a deletion when a backup is restored. It owns the register at
[`docs/security/data-lifecycle-register.md`](../../../docs/security/data-lifecycle-register.md) and
the procedure that document describes. It does not own the backup mechanics (`database-operations`),
the workspace predicate that makes any of it safe (`tenant-boundaries`), the table's shape
(`database-schema-design`), or the decision about a period, which is the owner's (`decision-records`).

## When to activate

- Any request to delete, export, anonymise or "clean up" data about a person or a workspace.
- Adding a column, a table or an integration that stores a name, a phone, an email, an address, a
  handle, a message body, a credential or an identifier issued by another platform.
- A retention question, a privacy-policy question, or a client's security questionnaire.
- A restore, because a restored database can resurrect rows a deletion removed.
- A change to `crm.audit_logs`, or a proposal to delete audit rows.

Not for: the authorization model (`tenant-boundaries`), or proving a restore works (`database-operations`).

## Required investigation

1. Read [`docs/security/data-lifecycle-register.md`](../../../docs/security/data-lifecycle-register.md)
   in full. It holds the inventory, the periods and the procedures; this skill holds the rules that
   decide when to use them.
2. Read `docs/security/generic-delete-lifecycle-policy.md`: the generic delete allow-list, the
   soft-delete rule and the refusal for `users`, `workspaces`, attachments, audit logs and tokens.
3. Read the migration that created the table you are touching, not `db/schema.sql` (a partial
   snapshot). A column added by a later migration is easy to miss and is exactly where a new personal
   data field hides.
4. Read the handler that writes the row. A derived column (`crm.companies.search_text`,
   `search_tokens`, `normalized_name`) is written by code, so a deletion that clears the source column
   and not the derived one leaves the data searchable.
5. For anything touching backups, read `docs/database/backup-restore.md` and the last drill record in
   `docs/database/backup-restore-drill.json`.
6. Check `docs/decisions/decision-log.md` for the current status of D-010 before quoting any period.

## Engineering principles

- **A retention period is a decision with a reason and an owner.** A number nobody decided is a guess
  with a schedule, and it will delete something a client needed.
- **Deletion reaches every copy, or it is not deletion.** The row, the derived column, the object, the
  audit values, the identity record and the backup window. Name the ones you cannot reach.
- **Personal data is a column, not a table.** `crm.companies` is a business record whose `phone`
  column is personal; treating the table as one class is how the wrong thing gets deleted.
- **The audit trail is evidence, so it is redacted, never deleted.** The values go; the identifiers
  and the fact that a change happened stay.
- **A restored backup is a new copy of old data.** It has to be reconciled with every deletion
  request that happened after its recovery point before it serves traffic.
- **Say what you could not reach.** A deletion report that lists the surfaces it did not touch is
  honest; one that says "deleted" is not.

## Current state, dated 2026-12-22

| Thing | State |
| --- | --- |
| A written retention policy | **None.** `database-operations` says so and forbids inventing one. The register proposes periods; D-010 is the decision that would approve them |
| A purge job | **None.** Every "purge path today" cell in the register reads none |
| The audit table's retention | **Open.** It has no policy, and it is the number D-010 carries |
| Deletion mechanics that exist | Generic delete allows hard delete only for `saved_views`; everything else soft-deletes through `is_deleted` or needs a domain handler; `users`, `workspaces`, attachments, audit logs and API tokens are refused outright |
| Deletion requests that exist | Meta's data-deletion callback: `api/social/data-deletion.ts` verifies the `signed_request` with `META_APP_SECRET`, stores the request in `crm.social_data_deletion_requests`, and returns a confirmation code |
| Identity | Firebase Auth holds the sign-in record; `crm.users` is a mirror. No Admin SDK path exists in the codebase |
| Media | WhatsApp media is copied to S3 (`S3_*` variables); the object and the row are separate lifetimes |
| The demo workspace | `crm.workspaces.is_demo` is read-only for writes (`assertWritableWorkspace`), so it is not a place to rehearse a real deletion |

## Implementation guidelines

### Adding a retention class, in order

1. Name the class and the tables it covers. A class that mixes a business record with contact details
   gets split, because their clocks start at different events.
2. Pick the clock: creation, last update, terminal status, or the end of the workspace. Write it in the
   register's "from" column. `crm.companies` starts at `updated_at`, not at creation, because a live
   deal is a reason to keep it.
3. State the reason in one sentence a client could read. "Because the law says so" is not a reason;
   "24 months covers a renewal cycle and a contract dispute" is.
4. Add the column to the register in the same pull request as the column, the table or the integration.
   A new personal-data column with no register row is an incomplete change.
5. Do not write the purge. A purge needs the approved period, a dry run, a backup reference and
   row-count reconciliation (`database-operations`). Until D-010 is approved, the register row is the
   deliverable.

### Personal data by column: the rule

- Every column that can identify a person appears in §1 of the register with the reason it is
  personal and what a deletion does to it.
- **Derived columns count as copies.** `crm.companies.search_text` concatenates name, address, phone,
  email, website, notes and joined lookups, and `search_tokens` indexes the same values. Clearing
  `notes` and leaving `search_text` means a search for the person's name still finds them. Blank the
  derived column in the same statement, or rebuild it with the same builder that writes it.
- **A credential is personal data.** `token_ciphertext`, `credentials_ciphertext` and `key_ciphertext`
  belong to a person or a workspace; they are never exported, never logged, and are deleted by an
  explicit act, not by a cascade nobody watched.
- **A suppression row is kept, not deleted.** `crm.email_suppressions.address` must outlive the
  contact row, or the next campaign mails someone who complained.
- A test fixture uses a synthetic value. A real phone number, email or name in a fixture, a snapshot
  or a screenshot is a disclosure (`database-testing`).

### The deletion procedure

The statements are in §3 of the register. The order is the rule:

| # | Step | Why it is here and not later |
| --- | --- | --- |
| 0 | Write the audit row for the request | An interrupted deletion must still be visible |
| 1 | Soft-delete the domain row through its own lifecycle | The product's delete path knows the relationships; raw SQL does not |
| 2 | Delete the dependent content (events, outbox, channel messages) | Content keyed by the person, not by the row |
| 3 | Blank the derived columns | Otherwise the data is still searchable and still in an index |
| 4 | Redact the audit values, keep the rows | The trail shows the deletion happened; the values are gone |
| 5 | Delete the S3 objects the rows pointed at | The row is a pointer; the file is the copy that survives |
| 6 | Delete the identity record, or record that it was manual | `crm.users` is not the sign-in |
| 7 | Close a provider request (`crm.social_data_deletion_requests`) | The person holds a confirmation code |
| 8 | Record counts before and after, and the register row | A deletion without evidence is a claim |

What a deletion must reach, and what to say when it cannot:

| Surface | Reached by | If it cannot be reached |
| --- | --- | --- |
| `crm` rows | Steps 1 to 2 | Say which table and why |
| Derived columns and indexes | Step 3, plus the index that follows the column | Say the index was rebuilt or the column blanked |
| `crm.audit_logs` values | Step 4 | Never delete the row; report the redaction |
| S3 objects | Step 5, by `media_path` | Say the object remains and where |
| Firebase Auth | Step 6 | Say it is manual and record the uid |
| Provider-side (Meta) | Step 7 | Say the request is still open and its code |
| Backups | §5 of the register | Say which backup window still holds a copy |
| Logs and metrics | By not writing personal data there in the first place | Say the retention of what was already logged is unverified |

### The audit table, specifically

`crm.audit_logs` has no retention policy today. The rule, until D-010 is approved:

- **Never delete a row individually.** Not for a request, not to tidy up. The row is the evidence that
  a change happened.
- **Redact the values.** `previous_values`, `new_values` and any `changed_fields` entry that carries a
  value are replaced, in one statement, with `changed_fields = array['[redacted]']`.
- **Bulk age-out only under the approved period**, run after a backup, with a count before and after.
- **A restored backup re-applies the redactions** with the rest of the replay in §5.

The number itself is D-010. The skill does not carry it, because a skill is copied into every agent's
context and a policy number belongs in one place the owner edits.

### Backups versus deletion

1. Record the request with a UTC `requested_at` in the register's §6 table before purging.
2. Purge the live database.
3. Read the recovery point of the last drill.
4. After any restore, and **before the restored database serves traffic**, replay every request whose
   `requested_at` is later than that recovery point: steps 1 to 4 against the restored database, then
   the object, identity and provider actions.
5. Record the replay beside the drill in `docs/database/backup-restore.md`.

A restore is not complete until step 4 is done. A database that came back with a deleted person's
phone number in it is a disclosure, and "we restored from backup" is not a defence.

### Offboarding a workspace

- `crm.users` and `crm.workspaces` are refused by generic writes on purpose: offboarding is a
  dedicated flow, not a delete button.
- The workspace is the tenant root, and its children cascade from it. Deleting the workspace row is
  therefore a bulk destruction that needs the owner's explicit approval, a backup reference, a count
  of every child table, and a record of what was deleted.
- Before it runs: the S3 objects, the Firebase identity and any provider-side data are outside the
  cascade and must be listed and handled separately.

## Anti-patterns

- Inventing a retention period because a table has one.
- Deleting audit rows to satisfy a deletion request.
- Clearing a source column and leaving `search_text`, `search_tokens` or `normalized_name` intact.
- Deleting a `crm.email_suppressions` row, which re-enables mailing someone who asked not to be.
- Deleting a `crm.channel_messages` row and leaving the S3 object readable.
- Reporting "data deleted" while the identity record, the object, the provider request or a backup
  copy still holds it.
- Treating `crm.users` as the identity, when Firebase Auth is.
- A purge job written before its period is approved, or a purge without a backup reference.
- A restored database put into service with no replay of the deletion register.
- A test fixture, screenshot or PR comment carrying a real name, phone or email.

## Security considerations

- A deletion request arrives from a person, not from a payload. The Meta callback is authenticated by
  its signature; a request that arrives in an email or a chat is confirmed with the owner before
  anything is deleted.
- Every statement in the procedure carries the workspace predicate. A deletion that omits it is a
  cross-tenant destruction, not a cleanup.
- The register is a public document. It carries table and column names and periods, never a person's
  data, never a customer's name, never a sample value.
- The deletion register in §6 carries references, not identities: a ticket number and an internal id
  are enough to answer a question later and are not personal data on their own.
- A deletion is not a substitute for authorization. Removing a row does not revoke a session, a token
  or a provider grant; those are separate revocations (`database-operations`).
- Personal data in a log line, a metric label, an error message or an alert body is a disclosure with
  a retention nobody chose. That rule is already in `database-operations`; it applies here first.

## Testing and validation

| Claim | Evidence |
| --- | --- |
| A deletion reaches the derived column | After the procedure, a search for the person's name returns nothing: a test against `search_text`/`search_tokens`, not only against `contacts` |
| A deletion keeps the trail | The audit rows for the entity still exist with `changed_fields = array['[redacted]']` and null values |
| A deletion does not cross the tenant | The same subject id in another workspace is untouched |
| A suppression survives | The `crm.email_suppressions` row for the address still exists after the contact is purged |
| A restore is reconciled | Seed a request, restore a dump taken before it, run the replay, assert the rows are gone and the register records the replay |
| The register matches the schema | For a new column, the register row exists in the same pull request; for an existing one, §1 names it |

Run `pnpm run test`, `pnpm run typecheck`, and for anything touching a table `pnpm run db:migrate:dry`.
A deletion procedure is never validated on production data: use a disposable database seeded with
synthetic rows (`database-testing`).

## Definition of done

- [ ] The class, its clock and its reason are in the register, and the decision row is cited where the
      period is not yet approved.
- [ ] Every personal-data column the change adds appears in the inventory, including derived ones.
- [ ] The deletion procedure runs in the documented order and reaches the row, the derived column, the
      object, the audit values, the identity and the provider request, or names what it did not reach.
- [ ] Audit rows are redacted, never deleted.
- [ ] A restored backup is reconciled with every later deletion request before it serves traffic.
- [ ] The evidence exists: counts before and after, the register row, the audit row.
- [ ] No period, and no policy, was invented to fill a gap.

## External references

Opened 2026-12-22. Both are cited for what they state, not for what they imply.

- Egypt, Personal Data Protection Law No. 151 of 2020 with its Executive Regulations, English
  translation published by Andersen Egypt (PDF, 78 pages,
  `https://eg.andersen.com/wp-content/uploads/2026/02/Law-No.-151-of-2020.pdf`): Article 3 requires
  that data "not be retained for longer than necessary to fulfill the specified purpose"; Article 4
  requires erasure when the purpose expires and, where data is retained for a legitimate reason, that
  it "no longer [be] identifiable to the data subject", and requires a data record listing the
  categories of data and to whom it is disclosed; Executive Regulations Article 2 requires the
  retention period per purpose and a secured register recording "the period required for retaining
  each category of personal data separately"; Executive Regulations Article 3 requires erasure
  "immediately upon the expiration of the purpose" with notice to the data subject. **These article
  numbers come from that translation; the official Arabic text was not opened, so confirm them there
  before quoting them to a client.**
- Egypt's Personal Data Protection Center, [Laws and regulations](https://pdpc.gov.eg/en/laws-regulations):
  the Center was established under Law 151/2020, and its FAQ states that sensitive personal data
  includes financial data. That is why the payments boundary in `payments-and-billing` matters to this
  skill: card data would be sensitive personal data, and the rule is that it never arrives.

## Related skills

`database-operations` for the restore, the audit row's transaction and the refusal to invent a policy,
`tenant-boundaries` for the workspace predicate in every statement, `database-schema-design` for the
new-table and new-column gates, `payments-and-billing` for the card-data boundary, `decision-records`
for D-010 and any period the owner settles, `security-review` when a deletion touches an
authorization or a credential.
