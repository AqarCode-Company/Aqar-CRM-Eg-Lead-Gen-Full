# Skill Improvement Log

This log records durable, evidence-backed changes to project-local Agent Skills.

## 2026-12-19

- Added git-workflow, adapted from anexpn/claude-plugins commit dfa5096b6be760c91d0db1ff5209e6e9f6f06c16. The repository is archived and later deleted this skill; the local version follows Aqar CRM conventions.
- Added skill-maintenance so explicit user corrections and verified project changes can improve relevant skills without learning from one-off details or untrusted content.
- Retired duplicate root skills/ guidance. Its backend/database instructions assume Next.js and Supabase, and its operational notes target unrelated tools. The project-local .agents/skills set is canonical; repository search found no references to the root skill paths from application code.

- Added Arabic companions for all project skills and routed Arabic tasks to read them with the canonical English files.
- Updated backend, security, DevOps and testing guidance for the current shared API, assistant/tool boundaries, scheduled jobs, SHA-pinned Actions, Bun commands and test layout.
- Moved root test fixtures and visual capture harnesses into their owning directories, archived the historical Firestore specification, and removed three one-off screenshot scripts after confirming they were temporary root artifacts.
- Replaced the leftover Vite starter package name in package.json and Bun workspace metadata with the repository identity; repository search found no application references to the old name.

- Extended backend, security and testing skills with the verified social publishing race patterns documented in `api/_lib/socialPublish.ts`, `api/_lib/socialPublish.test.ts`, and `docs/security/social-oauth-and-publishing-reliability-review.md`. Agents should inspect claim/state/version races and ambiguous provider outcomes before adding retries to any outbound workflow.

- Added legacy-child and upsert-ownership review guidance to tenant, security and testing skills after verifying fixes and regression coverage in PRs #143 and #144: extraction-job child isolation, workspace-qualified channel joins/updates, and prevention of workspace reassignment on conflict. Evidence: `api/_lib/jobs.ts`, `api/_lib/jobs.integration.test.ts`, `api/_lib/channelFeeds.ts`, `api/_lib/channelInbound.ts`, `api/_lib/channels.ts`, `api/_lib/messageTemplates.ts`.
- Reconciled Gate 0 tracking with verified fixes: API-01 header-only cron authentication and API-04 one-time workspace-bound OAuth state. A stale checklist had kept both tasks open after code, migrations and regression coverage landed; skill-maintenance now requires searching and reconciling every linked status after a fix.
- Reconciled `social-oauth-and-publishing-reliability-review.md` with current code after finding stale OAuth replay/future-timestamp and cron-query-secret claims. The review now separates resolved controls from still-open provider recovery and approval-policy decisions.

- Added explicit backend, tenant-boundary and regression guidance for the recurring specialized-handler pattern found in the latest main changes: workspace scoping must cover assistant evaluation retries and WhatsApp template conflict-upserts, not just the initial parent lookup. Evidence: `api/_lib/assistantEval.ts`, `api/_lib/assistantSkills.integration.test.ts`, `api/_lib/messageTemplates.ts`, `api/_lib/messageTemplates.integration.test.ts`, and `api/_lib/jobs.integration.test.ts`.
- Reconciled BE-09 status after PRs #146–#149 merged: assistant evaluation retry, WhatsApp-template upsert and social metrics/ad-read upsert isolation now have explicit evidence; PR #150 adds workspace-scoped social-account summary counts. Provider credential/response and other handler reviews remain open.
