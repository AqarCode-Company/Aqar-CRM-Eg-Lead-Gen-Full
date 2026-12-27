# Post-migration review: security, accessibility, loading, language

- **Date:** 2026-12-27
- **Scope:** the seven applications under `apps/`, the shared packages and the API they call
- **Backlog rows:** B-76, B-77, B-78 and B-79 in the [execution backlog](../architecture/execution-backlog.md)
- **What it is not:** a penetration test, or a check of the live sites. It reads the code and runs the repository's own suites.

## 1. Security

| Boundary | What was checked | Result |
|---|---|---|
| Session | Every `(app)` layout and gate in the seven applications | No data-backed screen renders before the session is ready; `packages/permissions/src/sessionGate.test.ts` holds the rule |
| Identity and tenant | The dispatcher in `api/_lib/db.ts` and the boundary suites | The workspace comes from the verified token, never from the request; `tests/integration/dbTenantBoundary.postgres.test.ts` runs in CI |
| Demo workspace | Every exported function in `api/_lib` that writes its own statement | **Fixed.** Six did not refuse the demo workspace, listed below |
| Browser headers | `next.config.ts` in each application and `vercel.json` | **Fixed.** No application told the browser to refuse being framed by another site |
| Raw HTML | `dangerouslySetInnerHTML` in `apps` and `packages` | Seven uses, all the same constant theme script in the root layouts |
| Redirects | Redirects built from a query value | None found |

**Demo workspace.** The generic write path refuses it, but a function that writes its own statement has to ask by itself. A reviewer signed in to the demo could create an API token, decide or submit an assistant proposal, turn a company website into a proposal, and import a skill. Applying a proposal was refused, but as a server error. All six now answer 403, and `api/_lib/demoReadOnly.integration.test.ts` holds them. Syncing ads was closed the same way; it is switched off in this build. Three writes stay open on purpose: revoking a token, because ending access is always allowed; the assistant's own conversation; and the stored list of a provider's models.

**Browser headers.** Every application and the legacy client now send `X-Content-Type-Options`, `X-Frame-Options`, a `Content-Security-Policy` with `frame-ancestors`, `base-uri` and `object-src`, `Referrer-Policy` and `Permissions-Policy`. The policy does not restrict scripts yet: that needs a nonce on the framework's inline scripts and a list of the Firebase hosts, tried on a live site first.

Known and unchanged: the findings in [non-db-api-endpoints-and-trust-boundaries.md](../security/non-db-api-endpoints-and-trust-boundaries.md) about recording email events and carrying out data-deletion requests.

## 2. Accessibility

`.github/workflows/a11y-browser.yml` signs in to all seven applications and audits the sign-in screen and at least one screen behind it for each: contrast and names through axe, overflow at six widths, the keyboard walk, focus rings and target size. It gates on what `scripts/a11y/gate.mjs` lists.

It does not audit every screen. The browser journeys under `e2e/next` add an English and keyboard pass for the growth-operations screens.

## 3. Language

- Arabic and English hold the same keys, no message is empty and placeholders match. `tests/translation-parity.test.ts` now fails when that stops being true.
- **Fixed:** the issued copy of a proposal gave its two notices in English for everyone, the notice that replaces a broken dashboard section was Arabic for everyone, the select-all box on the companies table was named in English for everyone, and percentages and lists used Arabic marks in the English assistant and competitor screens.
- About 40 screens keep some of their words beside the component instead of in the shared files. Each one chooses by language, so a reader sees the right one, but a translator has to look in two places. The largest are `ProjectsView.tsx` in delivery-success and `EvidenceLibraryView.tsx` in market-research.
- The public legal pages (`packages/ui/src/legal`) are Arabic only.

## 4. Loading

The browser audit now records layout shift and the time of the largest paint for each application screen, in the Loading table of its report. Layout shift compares between runs. The paint time comes from a development server, so it only shows a screen that is far slower than the others.

Production numbers need the deployed sites and a signed-in person. They belong to the final readiness review, together with the target in [performance-lcp-remediation.md](./performance-lcp-remediation.md): 2.5 seconds at the 75th percentile.
