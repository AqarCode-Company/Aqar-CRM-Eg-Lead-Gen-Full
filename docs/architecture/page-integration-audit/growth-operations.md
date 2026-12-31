# Page and data integration inventory — growth-operations

Source snapshot: `ca4aaff0e2d8d205a42acfed7f6888523c21159a`.

This is a static import trace. Actions and collections are candidates reachable from the page, including shared service modules. A candidate is not proof that a particular control executes it. Verify handler calls, workspace scope and runtime results before marking a route accepted.

All data actions use the authenticated data API through `@aqar/api-client` (normally `POST /api/db/<action>`). Generic reads use `query` / `get` with a collection. Server dispatch and SQL live under `api/_lib/`.

| Route | Entry | Data actions / collections in reachable modules |
| --- | --- | --- |
| `/assistant` | `apps/growth-operations/app/(app)/assistant/page.tsx` | `api-token-mint`, `api-token-revoke`, `api-tokens`, `assistant-chat`, `assistant-eval-history`, `assistant-eval-start`, `assistant-eval-step`, `assistant-models`, `assistant-proposal-decide`, `assistant-proposals`, `assistant-provider-delete`, `assistant-provider-models`, `assistant-provider-options`, `assistant-provider-probe`, `assistant-provider-retest`, `assistant-provider-save`, `assistant-provider-test`, `assistant-settings`, `assistant-settings-update`, `assistant-skill-delete`, `assistant-skill-enable`, `assistant-skill-get`, `assistant-skill-import`, `assistant-skill-save`, `assistant-skills`, `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `countries` (collection), `opportunities` (collection), `pipelineStages` (collection), `regions` (collection), `sectors` (collection), `sources` (collection), `tags` (collection) |
| `/campaigns` | `apps/growth-operations/app/(app)/campaigns/page.tsx` | `campaign-approve`, `campaign-get`, `campaign-save`, `campaign-signals`, `campaigns`, `icp-profile-save`, `icp-profiles`, `offer-sources` |
| `/channels` | `apps/growth-operations/app/(app)/channels/page.tsx` | `channel-feed-add`, `channel-feed-remove`, `channel-feed-rotate`, `channel-feed-sync`, `channel-feeds` |
| `/growth-operations` | `apps/growth-operations/app/(app)/growth-operations/page.tsx` |  |
| `/imports` | `apps/growth-operations/app/(app)/imports/page.tsx` | `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `countries` (collection), `opportunities` (collection), `pipelineStages` (collection), `regions` (collection), `sectors` (collection), `sources` (collection), `tags` (collection) |
| `/jobs` | `apps/growth-operations/app/(app)/jobs/page.tsx` | `job-create`, `job-get`, `job-step`, `job-stop`, `jobs` |
| `/matching` | `apps/growth-operations/app/(app)/matching/page.tsx` | `work-matching`, `work-post-add`, `work-post-remove`, `work-post-status`, `work-profile-save` |
| `/` | `apps/growth-operations/app/(app)/page.tsx` |  |
| `/reports` | `apps/growth-operations/app/(app)/reports/page.tsx` | `reference-data`, `market-performance`, `comms-monitor`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `countries` (collection), `opportunities` (collection), `pipelineStages` (collection), `regions` (collection), `sectors` (collection), `sources` (collection), `tags` (collection) |
| `/settings` | `apps/growth-operations/app/(app)/settings/page.tsx` | `reference-data`, `api-token-mint`, `api-token-revoke`, `api-tokens`, `assistant-chat`, `assistant-eval-history`, `assistant-eval-start`, `assistant-eval-step`, `assistant-models`, `assistant-proposal-decide`, `assistant-proposals`, `assistant-provider-delete`, `assistant-provider-models`, `assistant-provider-options`, `assistant-provider-probe`, `assistant-provider-retest`, `assistant-provider-save`, `assistant-provider-test`, `assistant-settings`, `assistant-settings-update`, `assistant-skill-delete`, `assistant-skill-enable`, `assistant-skill-get`, `assistant-skill-import`, `assistant-skill-save`, `assistant-skills`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `countries` (collection), `opportunities` (collection), `pipelineStages` (collection), `regions` (collection), `sectors` (collection), `sources` (collection), `tags` (collection) |
| `/social` | `apps/growth-operations/app/(app)/social/page.tsx` | `campaign-approve`, `campaign-get`, `campaign-save`, `campaign-signals`, `campaigns`, `icp-profile-save`, `icp-profiles`, `offer-sources`, `social-account-connect`, `social-account-disconnect`, `social-account-save`, `social-accounts`, `social-ads-sync`, `social-calendar-create`, `social-calendar-get`, `social-calendars`, `social-generate-step`, `social-metrics-sync`, `social-oauth-start`, `social-post-approve`, `social-post-reject`, `social-post-schedule`, `social-post-update`, `social-replies`, `social-replies-sync`, `social-reply-draft`, `social-reply-ignore`, `social-reply-save`, `social-reply-send`, `social-report`, `templates-list`, `templates-sync`, `chatbot-answer-delete`, `chatbot-answer-save`, `chatbot-resume`, `chatbot-save`, `chatbot-staff-send`, `chatbot-test`, `chatbot-thread` |
| `/workflows` | `apps/growth-operations/app/(app)/workflows/page.tsx` | `workflow-control`, `workflow-instance-get`, `workflow-instance-page`, `workflow-start`, `workflow-template-list`, `workflow-validation-template`, `automation-monitor` |
| `/reset-password` | `apps/growth-operations/app/reset-password/page.tsx` |  |
| `/sign-in` | `apps/growth-operations/app/sign-in/page.tsx` |  |

## Source locations

### /assistant

- `apps/growth-operations/features/crm/assistantService.ts` — `api-token-mint`, `api-token-revoke`, `api-tokens`, `assistant-chat`, `assistant-eval-history`, `assistant-eval-start`, `assistant-eval-step`, `assistant-models`, `assistant-proposal-decide`, `assistant-proposals`, `assistant-provider-delete`, `assistant-provider-models`, `assistant-provider-options`, `assistant-provider-probe`, `assistant-provider-retest`, `assistant-provider-save`, `assistant-provider-test`, `assistant-settings`, `assistant-settings-update`, `assistant-skill-delete`, `assistant-skill-enable`, `assistant-skill-get`, `assistant-skill-import`, `assistant-skill-save`, `assistant-skills`
- `apps/growth-operations/features/crm/crmService.ts` — `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `countries` (collection), `opportunities` (collection), `pipelineStages` (collection), `regions` (collection), `sectors` (collection), `sources` (collection), `tags` (collection)

### /campaigns

- `apps/growth-operations/features/campaigns/campaignService.ts` — `campaign-approve`, `campaign-get`, `campaign-save`, `campaign-signals`, `campaigns`, `icp-profile-save`, `icp-profiles`, `offer-sources`

### /channels

- `apps/growth-operations/features/channels/channelService.ts` — `channel-feed-add`, `channel-feed-remove`, `channel-feed-rotate`, `channel-feed-sync`, `channel-feeds`

### /growth-operations


### /imports

- `apps/growth-operations/features/crm/crmService.ts` — `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `countries` (collection), `opportunities` (collection), `pipelineStages` (collection), `regions` (collection), `sectors` (collection), `sources` (collection), `tags` (collection)

### /jobs

- `apps/growth-operations/features/jobs/jobsService.ts` — `job-create`, `job-get`, `job-step`, `job-stop`, `jobs`

### /matching

- `apps/growth-operations/features/matching/workMatchingService.ts` — `work-matching`, `work-post-add`, `work-post-remove`, `work-post-status`, `work-profile-save`

### /


### /reports

- `apps/growth-operations/features/crm/crmService.ts` — `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `countries` (collection), `opportunities` (collection), `pipelineStages` (collection), `regions` (collection), `sectors` (collection), `sources` (collection), `tags` (collection)
- `apps/growth-operations/features/reports/MarketPerformancePanel.tsx` — `market-performance`
- `apps/growth-operations/features/reports/outgoingMessages.ts` — `comms-monitor`

### /settings

- `apps/growth-operations/features/crm/crmService.ts` — `reference-data`, `activities` (collection), `attachments` (collection), `auditLogs` (collection), `companies` (collection), `contacts` (collection), `countries` (collection), `opportunities` (collection), `pipelineStages` (collection), `regions` (collection), `sectors` (collection), `sources` (collection), `tags` (collection)
- `apps/growth-operations/features/crm/assistantService.ts` — `api-token-mint`, `api-token-revoke`, `api-tokens`, `assistant-chat`, `assistant-eval-history`, `assistant-eval-start`, `assistant-eval-step`, `assistant-models`, `assistant-proposal-decide`, `assistant-proposals`, `assistant-provider-delete`, `assistant-provider-models`, `assistant-provider-options`, `assistant-provider-probe`, `assistant-provider-retest`, `assistant-provider-save`, `assistant-provider-test`, `assistant-settings`, `assistant-settings-update`, `assistant-skill-delete`, `assistant-skill-enable`, `assistant-skill-get`, `assistant-skill-import`, `assistant-skill-save`, `assistant-skills`

### /social

- `apps/growth-operations/features/campaigns/campaignService.ts` — `campaign-approve`, `campaign-get`, `campaign-save`, `campaign-signals`, `campaigns`, `icp-profile-save`, `icp-profiles`, `offer-sources`
- `apps/growth-operations/features/social/socialService.ts` — `social-account-connect`, `social-account-disconnect`, `social-account-save`, `social-accounts`, `social-ads-sync`, `social-calendar-create`, `social-calendar-get`, `social-calendars`, `social-generate-step`, `social-metrics-sync`, `social-oauth-start`, `social-post-approve`, `social-post-reject`, `social-post-schedule`, `social-post-update`, `social-replies`, `social-replies-sync`, `social-reply-draft`, `social-reply-ignore`, `social-reply-save`, `social-reply-send`, `social-report`
- `apps/growth-operations/features/social/templateService.ts` — `templates-list`, `templates-sync`
- `apps/growth-operations/features/social/chatbotService.ts` — `chatbot-answer-delete`, `chatbot-answer-save`, `chatbot-resume`, `chatbot-save`, `chatbot-staff-send`, `chatbot-test`, `chatbot-thread`

### /workflows

- `apps/growth-operations/features/workflows/workflowService.ts` — `workflow-control`, `workflow-instance-get`, `workflow-instance-page`, `workflow-start`, `workflow-template-list`, `workflow-validation-template`
- `apps/growth-operations/features/workflows/automaticWork.ts` — `automation-monitor`

### /reset-password


### /sign-in




## Verified issue

The API reference was coupled to the audit-log request. An audit failure hid an otherwise available reference, and a reference failure had no retry. The reference now loads independently when opened and offers retry. This uses the configured API document origin and does not modify production data.
