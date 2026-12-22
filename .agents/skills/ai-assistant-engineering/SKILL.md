---
name: ai-assistant-engineering
description: Implement or review Aqar CRM LLM providers, assistant prompts, model selection, tools, or evaluations.
---
# AI Assistant Engineering

Read `docs/architecture/ai-assistant.md` and trace the current implementation before relying on status claims in documentation. Keep provider behavior behind the shared server-side adapter; never expose provider keys or let untrusted model output bypass authenticated server authorization.

Treat prompts, imported CRM content, retrieved records, and provider responses as untrusted. Scope every lookup and tool to the authenticated workspace, validate model/tool input with existing schemas, and preserve the proposal-and-human-approval boundary for changes. Keep tools narrowly allow-listed and default to no side effects.

Probe configurable models before making them selectable. Do not hard-code a provider catalogue or infer that a model is free from its name. Preserve explicit price-unknown states, attribute the actual provider/model and fallback, bound retries, and distinguish permanent model errors from transient provider failures.

For changes, read the relevant `api/_lib/assistant*` modules, migrations, and tests. Pair with `backend-api` for API/auth changes, `security-review` and `tenant-boundaries` for prompts/tools/data access, `neon-postgres` for persistence, and `testing-quality` for provider stubs and regressions. Keep secrets and live customer content out of tests. Never call a live model or alter provider credentials unless the user explicitly requests it.
