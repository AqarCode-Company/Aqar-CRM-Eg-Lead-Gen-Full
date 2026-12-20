# Integration Inventory

- **Inspected ref:** `main` @ `2c77acb219a660aea22fa76d1b896aa0d2052818`
- **Evidence:** `api/_lib/*` provider modules, `server.ts`, `vercel.json`, `.env.example`, `package.json`, `.github/workflows/*`, `ops/alerts.json`, `docs/social-media-service.md`, `docs/ai-assistant.md`, `docs/channel-sync.md`.
- **Status:** every external system the code talks to is listed. Whether each credential is actually provisioned in the deployment is **not** verified; that is recorded as unknown.

## Outbound providers

| Provider | Used for | Code | Credential(s) | Failure behaviour observed in code | Destination |
|---|---|---|---|---|---|
| **Firebase Auth** (Google Identity Toolkit) | user sign-in, ID-token verification | `src/firebase/*`, `api/_lib/tokenAuth.ts`, `firebaseTokenCache.ts` | `VITE_FIREBASE_*` (client), `FIREBASE_API_KEY` (server) | unauthenticated → `401`; misconfigured → `AuthNotConfigured` screen | `packages/auth` (client) + backend (verification) |
| **PostgreSQL / Neon** | all persistence | `api/_lib/db.ts`, `db/migrations/*` | `DATABASE_URL` | `ready` reports the failing dependency without leaking host or driver text | backend (unchanged, central) |
| **OpenRouter** (and any OpenAI-compatible base URL) | assistant chat, provider tests, social generation steps, competitor enrichment | `api/_lib/openrouter.ts`, `providers.ts`, `assistant.ts` | per-workspace provider key, sealed with `ASSISTANT_ENCRYPTION_KEY` | provider failure surfaces as a typed error to the UI (`providerFailure.test.ts`) | backend |
| **Meta Graph API** | Facebook/Instagram publishing, comments/replies, ads insights, WhatsApp sending, WhatsApp media | `api/_lib/socialGraph.ts`, `social.ts`, `socialInbox.ts`, `metaChatbotChannel.ts`, `whatsappOnboarding.ts` | `META_APP_ID`, `META_APP_SECRET`, `META_LOGIN_CONFIG_ID`, `META_VERIFY_TOKEN`, `META_GRAPH_VERSION` | token expiry and rate limits have dedicated handling and tests | backend |
| **Telegram Bot API** | chatbot channel | `api/_lib/telegramChatbot.ts`, `chatbotTransport.ts` | bot token per workspace (sealed) | webhook secret checked before processing | backend |
| **Resend** | transactional email; delivery events | `api/_lib/apiHandlers.ts`, `webhooks.ts` | `RESEND_API_KEY`, `EMAIL_FROM`, `RESEND_WEBHOOK_SECRET` | without the key the app falls back to `mailto` handoff and still logs the send | backend |
| **Google Sheets (public CSV/XLSX export)** | import source | `api/_lib/apiHandlers.ts` (`handleSheetsFetch`), `POST /api/sheets/fetch` | none (public documents only) | fetch failure returns a typed error to the import screen | backend |
| **S3-compatible object storage** | WhatsApp media persistence (Meta URLs expire) | `api/_lib/mediaStore.ts` | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | all five required together; without them media is skipped and the message is still stored | backend |
| **Vercel** | hosting, serverless functions, cron schedules | `vercel.json` | platform | only `main` deploys (`deploymentEnabled`) | per-app deployment (phase 8) |
| **GitHub Actions** | CI, e2e, a11y, CodeQL, migrations, release, labels, skills index | `.github/workflows/*` | repository secrets (`DATABASE_URL` for the migration job) | see [existing-behaviour-baseline.md](existing-behaviour-baseline.md) | repository |

## Declared but not wired

| Item | Evidence | Status |
|---|---|---|
| `@google/genai` + `GEMINI_API_KEY` | `package.json` dependency, `.env.example` entry, no import anywhere in `src/`, `api/`, `scripts/` | unused; see risk R-12 |
| `GROQ` / `generativelanguage` references | only in `scripts/seed-assistant-providers.ts` and provider tests, as example provider base URLs | configuration examples, not an integration |

## Inbound (providers calling us)

| Endpoint | Provider | Verification | Consequence of breaking the path |
|---|---|---|---|
| `POST /api/webhooks/meta` | Meta (Facebook, Instagram, WhatsApp) | verify token + signature | provider retries then disables the subscription |
| `POST /api/webhooks/telegram` (rewritten to `/api/webhooks/meta` on Vercel) | Telegram | `x-telegram-bot-api-secret-token` | bot stops receiving updates |
| `POST /api/webhooks/resend` | Resend | signature (`RESEND_WEBHOOK_SECRET`), raw body preserved | delivery events lost |
| `GET /api/social/oauth` | Meta OAuth | signed `state` carrying the workspace | accounts cannot be connected |
| `POST /api/social/data-deletion` | Meta data-deletion request | signed request | compliance obligation unmet |
| `GET /api/channels/feed` | external calendar clients | per-feed token | subscribed calendars go stale |

## Scheduled work

| Schedule | Route | Where declared |
|---|---|---|
| daily 16:00 | `/api/cron/social` | `vercel.json` |
| daily 03:15 | `/api/channels/feed` | `vercel.json` |
| every 15 minutes | `/api/channels/feed` (`channel-sync-retry`) | `vercel.json` |
| nightly 02:00 | e2e journey | `.github/workflows/e2e.yml` |
| weekly Monday 04:43 | CodeQL | `.github/workflows/codeql.yml` |

Vercel cron sends `CRON_SECRET` as a bearer token; without it the cron route refuses. The Express adapter applies its own fixed-window limits to the same routes.

## Monitoring and alerting

| Item | Evidence |
|---|---|
| Prometheus metrics | `api/_lib/metrics.ts`, `GET /api/metrics` |
| Alert rules | `ops/alerts.json`, `scripts/check-alerts.mjs` (`npm run alerts:check`) |
| Readiness probe | `GET /api/ready` |

## Test-only integrations

| Tool | Purpose | Evidence |
|---|---|---|
| Firebase Auth emulator | local rig and e2e | `api/_lib/authEmulator.ts`, `scripts/rig-up.sh`, `src/firebase/emulator.ts` |
| Chrome via `puppeteer-core` + `axe-core` | browser accessibility audit and e2e journey | `scripts/a11y/audit.mjs`, `e2e/journey.mjs` |
| Disposable PostgreSQL 16 | migration replay and integration suites | `ci.yml`, `tests/integration/*` |

## Unknowns (do not guess)

1. **Credential provisioning:** whether `META_APP_*`, `RESEND_*`, `S3_*`, `CRON_SECRET`, `PRICING_ADMIN_UIDS` and `ASSISTANT_ENCRYPTION_KEY` are set in the deployed environment is not visible from the repository. Every one of them changes what the migrated app can do.
2. **Meta app type and review state:** `.env.example` states the app must be of type Business; the actual app's review status is not in the repository.
3. **Provider account ownership:** which Meta pages, Instagram accounts, Telegram bots and Resend domains belong to the workspace is data, not code.
4. **Outbound IP or egress requirements:** none are declared; any provider that allow-lists IPs would break under a different host.

Each unknown is a Phase 8 (deployment) blocker if it is still unknown then.
