# The AI assistant

An assistant inside the CRM. It talks to a model the owner picks, from the owner's own OpenRouter
account, and it can only propose changes: the owner approves, and the change is applied by the app's
own code when the owner acts on it.

## What exists now

| Part | State |
| --- | --- |
| OpenRouter adapter: live catalogue, free/paid by price, chat call, account quota | built, tested, exercised against the live API |
| Provider key: server-side only, sealed at rest, masked hint back | built, tested |
| Model picker: free and paid groups, price per million tokens, context window | built, rendered |
| Kill switch | built; the server refuses a chat when it is off |
| Tool registry and permission engine (propose-only) | built, tested |
| Widget: chat, proposals with approve/reject, quota line, congestion message | built, rendered against a harness stub |
| API token screen: mint, list, revoke, scopes | built, rendered |
| Token enforcement on the API | **not built** |
| Skills layer and its evaluation harness | **not built** (tables exist, no code) |
| Jobs: customer email, support reply, lead work, dev help, search | **not built** |

## The rules the build follows

**The key never leaves the server.** The browser sends it once. The server checks it against
OpenRouter, seals it with AES-256-GCM under `ASSISTANT_ENCRYPTION_KEY`, and returns a masked hint
(`sk-or-v1…a1b2`). No endpoint returns the key, and no branch of the code that stores it returns it
either. A test asserts that a chat result never contains the key.

**Free and paid are read from the price.** A model is free only when every price it publishes is
zero. The catalogue contains models with a zero prompt and completion price that still charge per
request or per image (`google/lyria-4` charges per song), and those are paid. The `:free` suffix is
recorded as a hint, not used as the fact.

**The catalogue is fetched live, never written down.** `GET https://openrouter.ai/api/v1/models` is
paginated and cached for six hours with an explicit refresh. A hardcoded list would be wrong within
weeks, and the owner would pick a model that no longer exists.

**Only chat models are offered.** A model whose output modalities are not text alone (audio, image,
video) is left out of the picker, because a chat request to it fails with a 400 asking for audio
modalities and streaming.

**Free models are unreliable on purpose.** `google/gemma-4-31b-it:free` returns HTTP 429 with
"temporarily rate-limited upstream … shared_pool" under normal load. That is congestion at the
provider, not a fault in the account. The picker defaults to `openrouter/free`, the router alias
that picks whatever free model is available, and a 429 falls back to another free model **once**. A
second failure is reported plainly, with the reset time, and never retried in a loop.

**Some free models answer with `content: null`.** The text arrives in `reasoning`, sometimes with
`finish_reason: "length"`. The adapter uses that text and tells the caller, and the widget says the
reply was cut off rather than showing an empty bubble.

**The assistant proposes; the owner applies.** `api/_lib/assistantTools.ts` declares every tool with
permission `propose`. The type has no other member, so a tool cannot be declared with one, and the
chat handler refuses any tool name that is not in the registry. A proposal is a row in
`crm.assistant_proposals`; approving records the decision and nothing else. Applying is the app's own
action, on the owner's press, through the CRM service layer.

**The switch is a real stop.** Turning the assistant off writes `enabled = false`, and the server
refuses a chat while it is off, so hiding the panel is not what stops it.

## Configuration

| Variable | Purpose |
| --- | --- |
| `ASSISTANT_ENCRYPTION_KEY` | 32 bytes, base64. Seals the provider key at rest. Without it, saving a key is refused with a 503 rather than storing a key in the clear. |

Generate one:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

The provider key itself is not an environment variable. It is entered on the assistant screen and
stored per workspace in `crm.assistant_settings`.

## Endpoints

All of them are `POST` on the existing `/api/db/` surface, authenticated by the Firebase ID token and
scoped to the caller's workspace:

| Action | Does |
| --- | --- |
| `assistant-models` | The catalogue, grouped free and paid, with `force` to refresh |
| `assistant-settings` | Settings, the masked key hint, and the account's own quota |
| `assistant-key-save` | Verify and seal a provider key |
| `assistant-key-clear` | Remove the key |
| `assistant-settings-update` | Default model, on/off |
| `assistant-chat` | One turn: the model call, the stored messages, and any proposals |
| `assistant-proposals` | List proposals |
| `assistant-proposal-decide` | Approve or reject |
| `assistant-proposal-applied` | Record that the owner's own action applied it |
| `api-tokens` / `api-token-mint` / `api-token-revoke` | The Instinct integration's tokens |

## Database

`db/migrations/0002_assistant.sql` adds `crm.assistant_settings`, `assistant_messages`,
`assistant_proposals`, `assistant_skills` and `assistant_skill_runs`, all scoped by `workspace_id`.
It is applied on the live database.

## What is verified, and how

- The adapter against the live API: the catalogue (472 models, 451 usable in chat, 14 free by
  price), the account endpoint (`is_free_tier: true`, free-model daily 2 of 50 at the time), a real
  completion through `openrouter/free` (which came back with `content: null`, the text in
  `reasoning`, `finish_reason: "length"` — the case above), and a 429 from a congested free model.
- The permission engine: no tool can apply, unknown tools are refused, invalid payloads are refused,
  undefined fields are dropped.
- The screens: the widget and the assistant screen rendered against a harness stub over a dump of the
  production data. **No live model call was made through the deployed app**: that needs
  `ASSISTANT_ENCRYPTION_KEY` set in the deployed environment and the key entered on the screen.

## Not built yet

- Token enforcement: tokens can be minted and revoked, but no endpoint accepts one yet, so the
  Instinct integration cannot read or write through it until that lands.
- The skills layer and its evaluation harness.
- The jobs (email drafts, support replies, lead work, dev help, search).
