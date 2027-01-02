# The AI assistant

An assistant inside the CRM. It talks to a model the owner picks, from the owner's own OpenRouter
account, and it can only propose changes: the owner approves, and the change is applied by the app's
own code when the owner acts on it.

## What exists now

| Part | State |
| --- | --- |
| Two adapters: OpenRouter (priced catalogue) and a generic OpenAI-compatible one | built, tested, exercised against the live APIs |
| Providers: add by name + base URL + key, tested before saving, per workspace | built |
| Model probing: a model is selectable only after it answered | built, exercised live |
| Provider keys: server-side only, sealed at rest, masked hint back | built, tested |
| Model picker: free and paid groups, price per million tokens, context window | built, rendered |
| Kill switch | built; the server refuses a chat when it is off |
| Tool registry and permission engine (propose-only) | built, tested |
| Widget: chat, proposals with approve/reject, quota line, congestion message | built, rendered against a harness stub |
| API token screen: mint, list, revoke, scopes and expiry | built, rendered |
| Token enforcement on the API | built, tested: workspace-bound hash lookup, explicit action/collection scope allow-list, privileged-action denial, immediate revocation and 90-day expiry |
| Skills layer and its evaluation harness | **not built** (tables exist, no code) |
| Jobs: customer email, support reply, lead work, dev help, search | **not built** |

## Two adapters, not one per vendor

`api/_lib/providers.ts` holds the whole provider surface:

- **OpenRouter** — its catalogue carries per-model pricing, which is what lets the picker group free
  and paid and show a price per million tokens.
- **OpenAI-compatible** — the same chat-completions shape with a different base URL. Gemini
  (`https://generativelanguage.googleapis.com/v1beta/openai`), Groq
  (`https://api.groq.com/openai/v1`), Zhipu, SiliconFlow, Mistral and the rest are configuration: a
  name, a base URL and a key, stored per workspace. Adding a provider is not a code change.

A provider is tested before it is saved: the app lists its models and spends one minimal call, and
only stores it when that call answers. The key is sealed and only a masked hint comes back.

**A base URL is configuration with a boundary.** It has to be `https`, or `http` on a loopback host,
which is what a local model in development uses. It may not carry credentials in the address, and it
may not point at a private, link-local or carrier-grade-NAT address, a `.local` or `.internal` name, or
an IPv6 literal. `resolveChatBase` in `api/_lib/openrouter.ts` refuses it before the request goes out,
so a workspace's provider row cannot aim the app at an internal service and hand the answer back as
model output.

**A catalogue is not proof a model works.** Gemini lists `models/gemini-2.5-flash` and answers it
with HTTP 404 "no longer available to new users". So every model is probed with one minimal call,
the result is stored with its timestamp, and only a model whose probe answered `ok` is offered in the
picker. A 404 marks the model unavailable and drops it out of selection; a 503 is treated as
transient (the provider is degraded, not the model) and is what the fallback path exists for.

**Fallback is never silent.** A request moves to another provider only when that provider has
`allow_fallback` set, it happens once, and the answer carries `answeredBy` (provider and model) plus
`fellBackFrom`. The widget always shows which model actually replied.

**Cost is per provider and per model**, because prices differ by orders of magnitude between them.
Each assistant message stores the provider, the model and the estimated cost in USD, and a provider
that publishes no prices yields `null` rather than a guessed zero.

## The rules the build follows

**The key never leaves the server.** The browser sends it once. The server checks it against
OpenRouter, seals it with AES-256-GCM under `ASSISTANT_ENCRYPTION_KEY`, and returns a masked hint
(`sk-or-v1…a1b2`). No endpoint returns the key, and no branch of the code that stores it returns it
either. A test asserts that a chat result never contains the key.

**An unpriced model is not a free model.** A provider that publishes no pricing yields
`priceKnown: false` and a null price; the picker says "سعره غير معلن" instead of inventing zero.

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

## Verified live

- Gemini through the generic adapter: 73 models listed; `models/gemini-2.5-flash` probed
  **unavailable** (HTTP 404), `gemini-3.5-flash-lite` probed **ok**, `gemini-flash-latest` probed
  **transient** (HTTP 503). Both the prefixed (`models/…`) and bare ids answer on that surface.
- OpenRouter through both adapters: 435 models on the generic `/models` path (no pricing →
  `priceKnown: false`), 472 on its own catalogue with pricing, and `openrouter/free` probing ok and
  answering a real completion.
- The account endpoint: `is_free_tier: true`, free-model daily quota read from the response.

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
