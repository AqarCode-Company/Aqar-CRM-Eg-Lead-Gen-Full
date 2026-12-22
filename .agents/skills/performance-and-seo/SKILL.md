---
name: performance-and-seo
description: Hold performance and search behaviour to what this repository actually measures - the source-level performance guards, the browser audit rig, and the split between the noindex application and the indexable public pages.
---
# Performance and SEO

## Purpose and scope

Owns load behaviour and discoverability: what is measured today, what the guards assert, which pages are indexable, and what a new app must preserve. It does not own accessibility review (`web-design-guidelines`), rendering rules (`react-best-practices`), or the deploy pipeline (`devops-vercel`).

Load behaviour here means the browser: what ships, what it costs to render, and whether a page is found. The server-side latency budget, the pool, the capacity model and the cost per user are `performance-and-capacity`; the run that proves them is `load-testing`. A server render that blocks first paint is the one place the two meet, and the browser budget wins there, because the user is waiting on the screen.

## When to activate

- A change adds a dependency, a route, a large component, an image, a font, or a data fetch.
- A page feels slow, a bundle grows, or a test that guards the shell fails.
- Adding or moving a public page: legal, marketing, a landing surface.
- Setting up a Next.js app and deciding its metadata, caching and measurement.
- Any question of the form "is this fast enough" or "will this be indexed".

## Current state

Read the tree; the frontend has not migrated yet.

- **The application is `noindex, nofollow`.** `index.html` sets `<meta name="robots" content="noindex, nofollow">`. That is deliberate: it is an authenticated product, not a marketing site.
- **The indexable surface is generated.** `scripts/generate-public-seo.mjs` reads `packages/ui/src/legal/legalConfig.ts`, requires an `https:` `appUrl`, and writes the public pages (privacy policy, terms, data deletion and their confirmation route) into `dist/`. `vercel.json` rewrites those paths to their static files. If `LEGAL.appUrl` is unset the build fails, which is the intended behaviour.
- **Metadata lives in one place today.** `index.html` carries the title, description, Open Graph and Twitter tags, icons, `manifest.webmanifest`, `theme-color` and the Meta domain-verification tag. There is no per-route metadata because there is one document.
- **Performance is guarded structurally, not benchmarked.** `src/lib/performance.guard.test.ts` asserts the shape of the read path from source: workspace bootstrap in a single round trip; no provisioning inside read handlers; tenant scope kept in each read; one workspace snapshot instead of a re-read; concurrent cold token verification coalesced; aggregate DB timing exposed without caching private responses; CRM service code kept out of the statically loaded shell; the Opportunities heading rendering while reference data is pending; the Arabic semibold face preloaded; the authenticated shell mounting before API completion. These are regression guards for a known slowness, and they run in the unit suite.
- **Browser measurement exists as an audit, not a budget.** `scripts/a11y/audit.mjs` walks 20 routes (a `core` subset is required) and checks axe violations, horizontal overflow against the viewport, and transitions or animations longer than 0.3 s. It fails on a visible reason rather than a selector timeout. There is no Lighthouse run and no size budget in CI.
- **Target, not yet true:** per-app Core Web Vitals budgets, per-route and per-locale metadata in an App Router app, a sitemap and robots policy that keeps the app out of the index and the legal pages in it.

## Required investigation

1. Which surface is this: the authenticated app (noindex) or a public page (indexable)? Getting that wrong is the whole SEO decision.
2. What does the guard suite already assert about the path you are touching? Read the test before changing the shell, the bootstrap or the provider calls.
3. What ships to the browser? For the Vite app, the build output under `dist/`; for a Next app, the `next build` output. Intent is not evidence.
4. What is the cost you are adding: a dependency in the initial chunk, an extra round trip, a font, an image, a client component that should be a server one?
5. Is the page reachable and linked? A generated public page that no link points at, and no sitemap lists, is not discoverable however good its metadata is.

## Engineering principles

- **Measure what exists.** The repository has structural guards and a browser audit; it has no benchmark. Do not claim a number you did not measure, and do not add a metric nobody will watch.
- **The guard is a contract.** A guard that fails means the read path changed shape; fix the path or update the guard deliberately, never delete it.
- **Indexability is a decision per surface.** The product stays out of search; the legal pages stay in. A new public page is an explicit addition to the generated set, not a side effect of a route.
- **Metadata is content.** Title, description and locale belong to the page that renders them, in both languages.
- **Prefer less work to faster work.** One round trip, one fetch, one font weight and one server render beat micro-optimisation of something that should not run.

## Implementation guidelines

**In the current app.** Keep CRM service code out of the statically loaded shell (the guard asserts it). Preload only a face the first screen actually paints. Do not add a client-side fetch that a server render or a single bootstrap call could replace. When you touch the read path, run the guard suite before and after and report both.

**In a Next.js app (target).** Metadata per route and per locale through the framework's metadata API, with a canonical URL and the same `noindex` on the authenticated surface. A `sitemap` and `robots` that exclude the app and include the public pages. Caching and revalidation chosen explicitly, not inherited. A budget for the initial client bundle, checked against the build output rather than assumed. Images and fonts sized and preloaded only where they paint.

**Public pages.** Add a page to the generator rather than hand-writing HTML. Keep `LEGAL.appUrl` HTTPS; the generator refuses anything else. Every public page keeps a stable path or ships a redirect, because a link a user published is a contract.

## The budgets

Starting values, set by the owner and changed by the owner with a reason. They are the number a change is measured against, not a claim about today.

| What | Budget | Measured by |
|---|---|---|
| LCP | 2.5 s | field p75 per route, or a lab run against a preview |
| INP | 200 ms | field p75; total blocking time is the lab proxy |
| CLS | 0.1 | the same run |
| API p95 | 1.5 s | `crm_api_duration_seconds`, the p95 |
| Sign-in | 500 ms | the same histogram, on the auth action |
| Statically loaded JS | 250 KB gzip | `pnpm build`, the gzip column |
| One route or feature chunk | 180 KB gzip | the same build output |
| Everything one screen loads | 400 KB gzip | the same build output |

The API number is not a new decision. `ops/alerts.json` already carries `ApiSlow` as `histogram_quantile(0.95, rate(crm_api_duration_seconds_bucket[5m])) > 1.5` over a 5-minute window with a 5-minute `for`, so a budget below 1.5 s would contradict the alert this project already pages a ticket on. Sign-in gets its own 500 ms because it happens before any screen and on every cold session, where the p95 includes token verification.

### What enforces each one

One of these fails a change on its own today; the rest are measured on request. Saying which is which is the point of this section.

- **Structure: `pnpm test`, and it does fail.** `src/lib/performance.guard.test.ts` is a real gate: ten named assertions about the read path, the static shell, the preloaded Arabic face and the shell mounting before data. A change that undoes one is red in CI.
- **Size: `pnpm build`.** Vite prints a gzip size per asset and the total is the sum over `dist/assets/*.js`; `react-best-practices` carries the one-liner that prints both. Nothing fails a build on size yet, so a change that crosses a budget reports the before and after in the PR body and the reviewer treats it as a finding.
- **API p95 and sign-in: `crm_api_duration_seconds`.** Read it from `/api/metrics` with `METRICS_TOKEN`, or evaluate the alert that already exists against captured metrics with `node scripts/check-alerts.mjs --metrics-file <file>`.
- **Core Web Vitals: a lab run, recorded by hand.** No Lighthouse job exists in CI, and none of these numbers is produced by a workflow. Run it against a preview deployment and keep the number with its URL and date, because a CWV claim without a run is not a measurement:

```bash
npx lighthouse <preview-url> --preset=desktop --only-categories=performance --output=json --output-path=/tmp/lh.json
node -e 'const r=require("/tmp/lh.json");console.log({lcp:r.audits["largest-contentful-paint"].numericValue,cls:r.audits["cumulative-layout-shift"].numericValue,tbt:r.audits["total-blocking-time"].numericValue})'
```

That is a one-off tool run, not a repository script: `lighthouse` is not in `package.json` and no workflow invokes it. LCP and CLS map straight to the table; INP has no lab equivalent, so total blocking time stands in for it and is reported as a proxy, never as INP.

A budget nobody measures is a wish. When a measurement crosses one, either the change shrinks or the budget moves in its own PR with the reason written down; a budget raised inside the change it judges is not a budget.

## Anti-patterns

- Adding Lighthouse, a bundle-size gate or a CWV budget in passing, with no owner and no threshold agreed.
- Deleting or loosening a guard because it failed after a refactor.
- Claiming "no performance impact" without the guard result and the build output.
- Making the authenticated app indexable, or a legal page `noindex`.
- Per-route metadata only in English while the Arabic page renders a different title.
- A generated public page with no sitemap entry and no internal link.
- Optimising a component that should not be in the client bundle at all.

## Security considerations

- `noindex` on the product is not access control; authentication is. Do not treat either as the other.
- A public page must not leak internal paths, workspace names, emails beyond the published support address, or a preview hostname in its canonical URL.
- The generator reads configuration at build time; a secret placed in `legalConfig.ts` would ship to the public page.
- A preview deployment must never be the canonical URL of a public page.

## Testing and validation

- `pnpm test` includes `src/lib/performance.guard.test.ts`; a change to the shell, the bootstrap, the provider calls or the DB read path must run it and report the result.
- `pnpm audit:a11y` for a browser-level check of the routes it covers, on a running app, with the visible failure reason recorded.
- `pnpm build` then inspect `dist/`: the generated public pages exist, the app document still carries `noindex`, and the assets the guard expects are present.
- For a Next app: the build output for what ships, and a rendered page for what is indexed.
- Say which of these ran on the exact commit and which did not.

## Definition of done

- The surface is named as app or public page, and its indexability matches.
- The guard suite passed, or the change to the read path is explained and the guard updated deliberately.
- Metadata is present per route and per locale on the pages that need it.
- Public pages are generated, linked, listed and canonically addressed; the app is still `noindex`.
- Any performance claim is backed by a measurement from this repository, and anything unmeasured is stated as unmeasured.

## Related skills

`react-best-practices` for rendering and bundle shape, `web-design-guidelines` for the accessibility review, `devops-vercel` for preview and production hosts, `testing-quality` for the command list, `performance-and-capacity` for the server-side budget and the capacity model, `load-testing` for the run that proves them.
