---
name: ai-assistant-engineering
description: Implement or review Aqar CRM LLM providers, assistant prompts, model selection, tools, or evaluations.
---
# AI Assistant Engineering

## Purpose and scope

Owns the assistant: the provider adapter, prompt assembly, model selection, the tool surface, the proposal-and-approval boundary and the evaluation suite. It does not own the API contract around it (`backend-api`), the tenant boundary it must respect (`tenant-boundaries`), or the data it reads (`neon-postgres`).

## When to activate

- Adding or changing a provider, a model, a prompt, a tool, or an evaluation.
- Changing what context the assistant may read, or what it may propose.
- A model returns something wrong, expensive, or unfaithful, and the cause is unclear.
- A new model or price appears and someone wants it selectable.
- Reviewing a diff under `api/_lib/assistant*` or a migration that touches assistant tables.

## Current state

Read `docs/ai-assistant.md` and trace the current implementation before relying on status claims in documentation.

- The implementation lives in `api/_lib/assistant.ts` (provider calls, key handling, the chat path), `assistantPrompt.ts` (prompt assembly), `assistantTools.ts` (the tool surface), `assistantSkills.ts` and `assistantEval.ts` (skills and evaluation), and `assistantJobs.ts` (background work), with integration tests beside them.
- Provider keys are sealed at rest with `ASSISTANT_ENCRYPTION_KEY`; rotating that key makes stored keys unreadable by design.
- API tokens carry a narrow vocabulary from `TOKEN_SCOPES` in `api/_lib/tokenAuth.ts`, and a token never decides proposals whatever scopes it holds.
- The assistant proposes; a human approves. That boundary is a product rule, not a UI convention.

## Required investigation

1. Which module owns the behaviour you are changing? Read it and its test before the prompt or the model.
2. What context does the assistant receive, and where is it assembled? Trace it to the query and check the workspace predicate on that query.
3. Which tools are available to this call, and can any of them act? A tool with a side effect needs an explicit decision, not a default.
4. What does the current model and provider actually cost and return? Probe before changing a default.
5. Which evaluation covers this behaviour, and what does it assert today?

## Engineering principles

- **Keep provider behavior behind the shared server-side adapter.** One place knows a provider's shape; nothing else branches on a provider name.
- **Never expose provider keys, and never let untrusted model output bypass authenticated server authorization.** The model is an input to the server, never a principal.
- **Treat prompts, imported CRM content, retrieved records and provider responses as untrusted.** A retrieved record can contain an instruction; it is data.
- **Scope every lookup and tool to the authenticated workspace**, and validate model and tool input with the existing schemas.
- **Preserve the proposal-and-human-approval boundary.** The assistant may draft a change; it does not apply one.
- **Keep tools narrowly allow-listed and default to no side effects.**
- **Probe configurable models before making them selectable.** Do not hard-code a provider catalogue, and do not infer that a model is free from its name.
- **Preserve explicit price-unknown states.** An unknown price is shown as unknown; it is never rendered as zero.
- **Attribute what actually answered.** The provider, the model and any fallback belong on the record, not inferred later.

## Implementation guidelines

**Adding a model.** Probe it first, record the probe (what you sent, what came back, the latency and the price you observed), then add it as selectable. Keep the price-unknown state if the price is not published. Never infer capability from a model's name.

**Prompt changes.** Assemble context explicitly, with the workspace predicate visible in the query rather than in a comment. Keep the instruction and the data separated, and say in the prompt which parts are untrusted content. A prompt change that adds context is a data-access change and needs the tenant check.

**Tools.** A tool's input schema is validated server-side, its output is bounded, and its permission is checked at the tool, not at the caller. A new tool that writes anything needs an approval path and a test proving the refusal.

**Failures.** Bound retries, distinguish a permanent model error from a transient provider failure, and record the failure with the provider and model. A timeout on a side-effecting call is ambiguous; do not retry blind.

**Cost and attribution.** Every stored result names the provider and model that produced it, plus the fallback if one was used, so a cost or quality question can be answered from the data.

## Anti-patterns

- A second provider branch outside the adapter.
- A prompt that concatenates a retrieved record without marking it as untrusted content.
- A tool that writes without an approval step.
- Hard-coding a model list, or treating a model as free because the name says so.
- Rendering an unknown price as `0`.
- Catching a provider error and returning a generic success.
- Retrying a timed-out side-effecting call without reconciliation.
- Calling a live model in a test, or putting a real key in a fixture.
- Widening what the assistant can read without a tenant test.

## Security considerations

- Prompt injection is the primary risk: retrieved records, imported spreadsheets and provider responses can carry instructions. The tool layer, not the prompt, is the enforcement point.
- A tool must never take its workspace from the model's output. It takes it from the verified principal.
- Provider keys are sealed with `ASSISTANT_ENCRYPTION_KEY` and never leave the server; a key in a client bundle or a log is a confirmed finding.
- An API token with `assistant:chat` can talk to the assistant and cannot decide proposals; do not widen the scope list to make a feature work.
- Model output that reaches the UI is rendered as text, not HTML.

## Testing and validation

- Provider tests use a stub, never a live model. Keep secrets and live customer content out of tests.
- A prompt or context change gets an evaluation case in `assistantEval`, with the expected shape rather than the exact wording.
- A tool change gets a refusal test: the wrong workspace, a malformed input, a permission the token does not hold.
- A model addition gets its probe recorded and, where the response is parsed, a fixture from the real shape.
- Run `pnpm test`, `pnpm typecheck` and `pnpm typecheck:server` on the exact commit and report what did not run.

## Definition of done

- The behaviour is behind the shared adapter, and no provider branch exists outside it.
- Every lookup and tool is scoped to the authenticated workspace, with a test that proves a foreign workspace is refused.
- The proposal-and-approval boundary still holds: the assistant cannot apply a change.
- Model selection is backed by a probe, prices are honest including unknown, and attribution is stored.
- Provider stubs cover the failure paths, and nothing live was called.
- Never call a live model or alter provider credentials unless the user explicitly requests it.

## Related skills

`backend-api` for the handler and auth around it, `security-review` and `tenant-boundaries` for prompts, tools and data access, `neon-postgres` for persistence, `testing-quality` for provider stubs and regressions, `observability` for what the assistant records.
