# Data lifecycle register

**Status: proposed, not approved.** No retention period in this register has been decided. Every
period below is a recommendation with its reason, waiting on the owner's decision recorded as D-010
in [the decision log](../decisions/decision-log.md). Until that row says `Approved (owner)`, no purge
job may be written or run for any class here, and no period may be quoted to a client as policy.

The skill that owns the procedure is `data-lifecycle-and-privacy`. This document owns the facts: the
column-level personal-data inventory, the per-table retention table, the deletion procedure and the
backup reconciliation procedure. It is checked against the migrations, not against memory; when a
migration adds a column that can identify a person, this register changes in the same pull request.

Baseline: `db/migrations` through `0036_workflow_foundation.sql`, read on 2026-12-22.

## 1. Personal data by column

"Personal data" here means anything that identifies or can identify a natural person, directly or in
combination: a name, a phone, an email, an address, a message body written by or about a person, a
handle, an external id that a platform uses for a person, or a credential that belongs to a person.

| Table | Column | Why it is personal | On a deletion request |
| --- | --- | --- | --- |
| `crm.users` | `email`, `display_name` | Identity of the signed-in owner | Clear the columns; the sign-in record lives in Firebase Auth, not here |
| `crm.workspaces` | `owner_email`, `owner_name` | Identity of the workspace owner | Clear on offboarding, keep the workspace id |
| `crm.contacts` | `full_name`, `job_title`, `phone`, `phone_e164`, `email`, `notes` | A named person at a company | Soft-delete, then purge by the approved procedure |
| `crm.contacts` | `has_whatsapp`, `preferred_language` | Attributes of a person, meaningful only with the row | Goes with the row |
| `crm.companies` | `name_ar`, `name_en`, `normalized_name` | A sole proprietor's name is a person's name; a company name alone is not | Purge only when the request names a sole proprietor |
| `crm.companies` | `address`, `region_label`, `phone`, `phone_e164`, `email`, `website`, `demo_url`, `notes` | Contact details of a person or a small business | Same |
| `crm.companies` | `search_text`, `search_tokens` | **Derived** from the columns above, and it is a full copy of them | Must be rebuilt or blanked in the same statement; clearing `notes` alone leaves the name in `search_text` |
| `crm.comms_events` | `address`, `subject`, `body`, `external_id` | The content of a conversation with a person | Purge by `contact_id` or `address` |
| `crm.comms_outbox` | `address`, `subject`, `body` | Same, for a message queued or sent | Purge by `address` once terminal |
| `crm.email_suppressions` | `address` | Personal, and the reason a person is not contacted again | **Keep the address only.** Deleting a suppression re-enables mailing someone who asked not to be mailed |
| `crm.channel_conversations` | `external_contact`, `display_name` | A person's handle on WhatsApp, Telegram, Messenger or Instagram | Purge with the conversation |
| `crm.channel_messages` | `external_contact`, `author_name`, `body`, `draft`, `media_path` | Message content written by a person | Purge by conversation; the object at `media_path` needs its own delete |
| `crm.channel_handoffs` | `detail` | Free text that can name a person | Purge with the conversation |
| `crm.channel_accounts` | `external_key`, `display_name`, `credentials_ciphertext` | Account identity and a credential | Delete on disconnect; a credential is never exported |
| `crm.social_accounts` | `display_name`, `token_ciphertext` | Account identity and a credential | Delete on disconnect |
| `crm.social_posts` | `caption`, `hashtags`, `media_url`, `design_brief`, `video_brief` | Content published about or by a person | Purge with the post; a published post also lives on the platform, which this database cannot delete |
| `crm.social_replies` | `author_name`, `author_external_id`, `body`, `draft`, `permalink` | A person's comment or message | Purge by `author_external_id` |
| `crm.social_metrics` | `raw` | Provider payload; can carry identifiers | Purge with the metrics window |
| `crm.whatsapp_templates` | `body`, `variables` | Templates usually carry placeholders, not people | Keep unless a real value was typed in |
| `crm.assistant_messages` | `content` | The owner's own words, and whatever they pasted | Purge by conversation or by retention |
| `crm.assistant_proposals` | payload columns | Can quote a contact's name | Purge with the thread it belongs to |
| `crm.assistant_providers` | `key_ciphertext`, hint | A credential belonging to the owner | Delete on removal; never export |
| `crm.api_tokens` | `token_hash`, label | A credential | Revoke, then purge the hash after the approved period |
| `crm.audit_logs` | `actor_label`, `previous_values`, `new_values`, `changed_fields`, `user_agent` | `previous_values` and `new_values` copy the field values that changed, including names, phones and emails | **Redact the values, keep the row.** See §4 |
| `crm.social_data_deletion_requests` | `meta_user_id`, `confirmation_code`, `note` | A person's platform id and the proof a request was handled | Keep as a compliance record |
| `crm.ideas`, `crm.workflow_*` | `title`, `summary`, free text, `decision_reason` | Business records that can contain a name | Purge with the workspace |
| `crm.competitor_*` | names, evidence text, URLs | Public business information, occasionally a named individual | Purge with the workspace |
| `crm.jobs`, `crm.job_items` | `domain`, `error` | A domain, and an error string that can echo a page title | Purge by retention |

Not in this table, and not covered by any period here: **Firebase Auth** (the sign-in record: uid,
email, provider), **Vercel logs** (whatever the code logged), and **S3 objects** (the media copies).
Each is a surface outside `crm`, and each is named in §5 as an open item rather than assumed handled.

## 2. Retention by table

Periods run from the timestamp named in the "from" column. "Purge path today" is what actually
exists; where it says none, the period is a decision with no implementation, and nothing may be
deleted on the strength of the table alone.

| Table | Class | Proposed period | From | Why this period | Purge path today |
| --- | --- | --- | --- | --- | --- |
| `crm.companies` | Business record with contact details | Workspace lifetime, then 24 months | Last `updated_at` | The CRM exists to hold this; 24 months covers a renewal cycle and any contract dispute | None |
| `crm.contacts` | Personal data | Workspace lifetime, then 24 months | Last `updated_at` | Same record as the company it belongs to | None |
| `crm.comms_events` | Conversation content | 24 months | `occurred_at` | Long enough to answer "what did we agree", short enough to be defensible | None |
| `crm.comms_outbox` | Message content | 90 days | Terminal status | It is a delivery record, not the record of the relationship | None |
| `crm.email_suppressions` | Suppression list | While the workspace lives | `created_at` | Must outlive the person's row, or we mail them again | None |
| `crm.channel_conversations` | Conversation | 12 months | `last_inbound_at` | Messaging windows are days; a year is generous for support | None |
| `crm.channel_messages` | Message content and media | 12 months | `created_at` | Same as the conversation; the S3 object follows it | None |
| `crm.channel_handoffs` | Operational note | 12 months | `created_at` | Tied to a conversation that expires | None |
| `crm.channel_feeds` | Configuration | Until removed | - | It is a setting, not a record | Manual delete |
| `crm.channel_feed_nights` | Derived availability | Past 30 days | `night` | The feed serves from `current_date - 1`; older nights are dead weight | None |
| `crm.social_posts` | Published content | 24 months | `published_at` or `updated_at` | Matches a year of reporting twice over | None |
| `crm.social_replies` | Third-party content | 12 months | `received_at` | Support horizon | None |
| `crm.social_metrics` | Aggregates | 24 months | `day` | Year-over-year comparison needs two years | None |
| `crm.assistant_messages` | Owner's own words | 90 days | `created_at` | The most incidental content in the database | None |
| `crm.assistant_proposals` | Derived proposals | 90 days | `created_at` | Useful while the thread is alive | None |
| `crm.assistant_skills`, `..._versions` | Configuration | Until removed | - | It is authored content | Manual delete |
| `crm.assistant_skill_runs`, `..._eval_runs` | Test output | 12 months | `created_at` | Evaluation history, not customer data | None |
| `crm.assistant_providers` | Credential | Until removed | - | A secret; deleting it is an explicit act | Manual delete |
| `crm.api_tokens` | Credential | Revoked, then 90 days | `revoked_at` | Long enough to explain a leak | None |
| `crm.api_rate_limits` | Counter | 1 day | `window_started_at` | A fixed window row is worthless after it closes | None |
| `crm.social_oauth_states` | Ephemeral token hash | 1 day after `expires_at` | `expires_at` | Single-use, minutes long | None |
| `crm.jobs`, `crm.job_items` | Run history | 90 days | `finished_at` | Enough to explain a run, not a history of domains | None |
| `crm.ideas`, `crm.workflow_*` | Business records | Workspace lifetime | - | Product decisions, not personal data by design | None |
| `crm.competitor_*` | Market research | 24 months | `created_at` | Prices and offerings age quickly | None |
| `crm.website_pricing_plans`, `..._addons`, `..._history` | Public catalogue and its audit | Workspace lifetime | - | The catalogue is public; its history is the record of a price | None |
| `crm.users`, `crm.workspaces` | Identity and tenant root | Workspace lifetime, then 30 days | Offboarding | The tenant is deleted as a unit; the cascade follows the foreign keys | None |
| `crm.audit_logs` | Audit trail | **24 months** (D-010) | `created_at` | The number the owner decides; see §4 | None |
| `crm.social_data_deletion_requests` | Compliance proof | 36 months | `received_at` | A person may quote the code long after the request | None |
| S3 media objects | Media copies | 12 months, with `crm.channel_messages` | Upload time | Meta's media URLs expire, so the copy exists for the same support horizon | None |

Two consequences worth stating plainly. **Every purge path says "none"**: this repository has no
purge job, and the periods above are therefore a decision about a job that does not exist yet. And
**a period without a class is not a policy**: `crm.companies` and `crm.contacts` cannot be purged by
date alone while a live deal depends on them, which is why their clock starts at `updated_at` and not
at creation.

## 3. Deletion on request, in the order it runs

The order matters: record first, so an interrupted deletion is still visible; redact the audit trail
last, so the trail shows the deletion itself.

```sql
-- 0. Record the request before touching anything. A row here is what makes the rest auditable.
insert into crm.audit_logs
  (id, workspace_id, actor_type, actor_label, action, entity, entity_id, changed_fields)
values ($1, $2, 'user', $3, 'data_deletion_requested', 'contacts', $4, array['request']);

-- 1. The domain row, through its own lifecycle: soft delete, never a bare delete.
update crm.contacts
   set is_deleted = true, updated_at = now()
 where workspace_id = $1 and id = $2
returning id;

-- 2. The conversation content that hangs off that person.
delete from crm.comms_events
 where workspace_id = $1 and contact_id = $2;
delete from crm.comms_outbox
 where workspace_id = $1 and address = $3 and status in ('sent','failed','skipped');
delete from crm.channel_messages
 where workspace_id = $1 and external_contact = $3;

-- 3. The derived copy. Clearing notes without this leaves the name searchable.
update crm.companies
   set notes = null, search_text = '', search_tokens = '{}'
 where workspace_id = $1 and id = $4;

-- 4. Redact the audit values, keep the rows.
update crm.audit_logs
   set previous_values = null, new_values = null, changed_fields = array['[redacted]']
 where workspace_id = $1 and entity in ('contacts','companies') and entity_id in ($2, $4);
```

Then the three surfaces SQL does not reach:

| Surface | Statement or action | What it must reach |
| --- | --- | --- |
| S3 media | `select media_path from crm.channel_messages where workspace_id = $1 and external_contact = $2 and media_path is not null;` then delete each object with the bucket's credential | The object, not only the row. Deleting the row leaves the file readable to anyone with the key |
| Firebase Auth | Delete the user with the Admin SDK or the console, and record the uid in the request's row | The sign-in record: `crm.users` is a mirror, not the identity. **No Admin SDK path exists in this repository today**, so this step is manual and must be recorded as such |
| Meta data deletion | `update crm.social_data_deletion_requests set status = 'completed', completed_at = now() where confirmation_code = $1;` | The confirmation the person was given, and the proof we answered it |

Finish with the evidence, not the intention: the count of each affected table before and after, the
register row in §6, and the audit row from step 0. A deletion is done when those three exist.

## 4. The audit table

`crm.audit_logs` has no retention policy today, and it is the one table where a naive period is
actively wrong: it is the evidence that a change happened, so deleting a row because it is old
destroys the trail exactly where it matters, and deleting a row because the person asked destroys the
proof that we honoured the request.

The rules, which the skill states and the decision row holds the number for:

1. **Never delete individual audit rows.** Not for a deletion request, not to tidy up, not to make a
   count look right.
2. **Redact the values, keep the row.** `previous_values` and `new_values` are the only columns that
   copy personal data; they are set to `null` with `changed_fields = array['[redacted]']`, and the
   identifiers (`entity`, `entity_id`, `action`, `created_at`, `actor_label`) stay.
3. **Age out in bulk, only under an approved period.** The proposed period is 24 months, recorded as
   D-010 with its reason. A purge for this table is a single age-bounded statement run after a backup,
   never a row-by-row delete.
4. **A restored backup re-applies the redactions, not the deletions.** §5.

The law points the same way. Egypt's Personal Data Protection Law 151/2020, in the English
translation opened on 2026-12-22, requires that data not be kept "longer than necessary to fulfill the
specified purpose" (Article 3), that the controller erase personal data when the purpose expires and,
where it is retained for a legitimate reason, ensure it "no longer [be] identifiable to the data
subject" (Article 4), and the Executive Regulations require a register recording "the period required
for retaining each category of personal data separately" (Article 2) and erasure "immediately upon the
expiration of the purpose" (Article 3). Article numbers are from that translation; the official Arabic
text was not opened, so they are quoted internally and confirmed before they are ever quoted to a
client.

## 5. Backups versus deletion

A backup is a copy of the database as it was. A deletion request does not reach it, and it must not:
editing a backup destroys the thing that makes it a backup.

| Step | What is done | Evidence |
| --- | --- | --- |
| 1 | The request is recorded in §6 with a UTC `requested_at` | The register row |
| 2 | The live database is purged per §3 | Counts before and after |
| 3 | The recovery point of the last drill is read from `docs/backup-restore-drill.json` (or from the drill's output, which prints it) | The recovery point timestamp |
| 4 | **Before a restored database serves traffic**, every request in §6 with `requested_at` later than that recovery point is replayed: §3 steps 1 to 4 against the restored database, then the S3, Firebase and Meta actions | A replay record naming each request and each table's counts |
| 5 | The replay is recorded beside the drill in `docs/backup-restore.md`, so the next restore has a checklist and not an improvisation | The drill record |

What that leaves: deleted data survives inside a backup until that backup ages out, and the size of
that window is the host's backup retention, which this repository has not verified (see
`database-operations`, "what is not proven yet"). Do not claim a deletion is complete without saying
which backup window still holds a copy.

## 6. Deletion register

Append one row per request. Never rewrite a row. No personal data in this table: a ticket or request
reference, the workspace, the subject's *internal* identifier, the scope, and the dates.

| Request ref | Workspace | Subject reference | Scope | `requested_at` (UTC) | Purged at | Replayed after restore |
| --- | --- | --- | --- | --- | --- | --- |
| - | - | - | - | - | - | - |

## 7. Open items this register does not settle

1. **The periods themselves.** Every number above is a recommendation. D-010 carries the audit-table
   number; the rest are listed there as one decision or as several, and nothing is purged until the
   owner answers.
2. **The purge job.** None exists, and `database-operations` forbids inventing one. Writing it needs
   the approved periods, a dry run, a backup reference and row-count reconciliation.
3. **Firebase Auth deletion.** No Admin SDK path exists in the codebase. Until it does, deleting a
   person's sign-in is a manual console action, recorded per request.
4. **Vercel log retention.** Not verified here. Structured logs must not carry personal data
   (`database-operations` already forbids it), but the retention of what was logged before that rule
   is a question for the host's plan.
5. **Backup retention window.** Not verified. The host is Neon; its backup retention is what bounds
   how long a deleted row lives on in a backup.
6. **The 36-month compliance period** for `crm.social_data_deletion_requests` and the 12-month
   messaging period are proposals with a reason, not legal advice. If a client contract or a sector
   rule sets a longer period, the contract wins and this register records it.
