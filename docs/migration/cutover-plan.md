# Cutover plan (Phase P8)

Issue [#201](https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/issues/201), migration roadmap phase 8. The legacy Vite routes remain the serving owner until this plan's gates pass; nothing here changes route ownership by itself.

## Ownership rule

Each URL has exactly one declared serving owner at a time. Today that owner is the legacy Vite application. A Next app becomes the owner for a URL group only after its slice PR is merged, its exact-head checks pass, and the owner approval below is recorded. No dual-serving of the same URL with two different DTO writers.

## Cutover order (after the stack merges)

1. **P2 foundation (#210)** merges. No route changes owner yet.
2. **Per app, in slice order:** market-research (P3), venture-studio (P3, `/ideas`), commercial-hub (P4), crm-sales (P5), growth-operations (P7). Every app that owns a URL group in the acceptance matrix has a step here: `/ideas` is assigned to venture-studio, so leaving it out of this list would have left that group on the legacy stack and made the condition for retiring Vite unreachable. For each URL group:
   - confirm the Next route passes the acceptance matrix row for that URL,
   - switch the serving owner for that URL group (routing/deployment configuration, not code deletion),
   - keep the Vite route reachable for rollback.
3. **Only after every URL group is owned by the Next apps** may Vite be retired, in a separately reviewed change.

## Rollback

- Rollback is a routing change back to the Vite owner; no data rollback is involved because the backend (PostgreSQL through `api/_lib`) is unchanged and remains canonical.
- The Vite application stays deployable (its suite passes unchanged: 850 tests across 110 files at the P5 head) until the retirement change is approved.
- No dual-write exists at any point: both runtimes call the same server actions with the same workspace-derived identity.

## Verification matrix (exact release candidate)

For every URL group before its ownership switch:

- Route parity: the acceptance matrix row for the URL, including nested states and direct links.
- Auth: for private routes, signed-out shows the sign-in screen and signed-in loads, with the API deriving the workspace from the verified token. For the public routes (`/privacy-policy`, `/data-deletion`) the check is the opposite one: each loads signed out, because their acceptance rows require unauthenticated access and a sign-in gate would fail a correct public page.
- Locale: Arabic RTL default and English LTR (`pnpm test:next-locale` covers the rendered shells).
- API surface: all `api/` endpoints and the Telegram webhook callback path stay served by the existing backend adapters in both runtimes.
- Background flows: jobs, imports and the assistant chat use the same server actions.
- Rollback: switch back to the Vite owner and confirm the flow still works.

## Owner approval

Record the approving owner and date here when the cutover is authorized. Until then the legacy application keeps serving every route.

- Owner approval: _pending_
