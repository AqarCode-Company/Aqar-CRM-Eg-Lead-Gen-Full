# Technical SEO Audit & Implementation

## Scope and indexing policy

AqarCode CRM is an authenticated workspace application. The authenticated root, login surface, CRM routes, record details, dashboards, reports, and API responses must not be indexed. The repository exposes a small set of public legal pages outside the authenticated provider:

- `/privacy-policy`
- `/terms`
- `/data-deletion`
- `/data-deletion/confirmed` (sensitive confirmation state; must remain noindex)

This implementation deliberately does **not** make the CRM application public to search engines. It allows indexing only for the three public legal routes above.

## Findings addressed

| Finding | Risk | Remediation |
|---|---|---|
| Root `index.html` had global `noindex, nofollow` inherited by all public legal routes. | Public policy pages could not be indexed. | Keep the SPA entry point noindex; generate route-specific HTML documents for public routes with explicit index/follow metadata. |
| Express set `X-Robots-Tag: noindex, nofollow` on every response. | Response header overrode page-level indexing intent for public legal pages. | Scope the header to all paths except the explicit public indexable allowlist. APIs and private app routes remain noindex. |
| No robots.txt or sitemap.xml existed in the public assets. | Crawlers had no explicit crawl policy or sitemap discovery path. | Generate both from `LEGAL.appUrl`; default-deny crawling and allow only the three public legal URLs. |
| All SPA paths shared the same static HTML metadata. | Duplicate/generic title, description, canonical and social metadata across route URLs. | Build route-specific HTML shells for legal pages with unique title, description, canonical, Open Graph, Twitter summary card, and WebPage JSON-LD. |
| Vercel build command invoked `vite build` directly. | SEO generation and existing asset/style verification could be bypassed in production deploys. | Route Vercel through `npm run build`; the package build now runs style guard, Vite, SEO generation, and asset/SEO verification in sequence. |

## Build contract

`npm run build` must execute in this order:

1. `scripts/check-style-layer.mjs`
2. `vite build`
3. `scripts/generate-public-seo.mjs`
4. `scripts/verify-build-assets.mjs`

The SEO generator reads `LEGAL.appUrl` and `LEGAL.supportEmail` from `src/legal/legalConfig.ts`, rejects non-HTTPS canonical origins, writes the four public route HTML shells, and generates `robots.txt` and `sitemap.xml` from the same canonical source.

The asset verifier asserts that:
- all SEO artifacts exist;
- each legal route has the expected canonical;
- the three intended public routes explicitly allow indexing;
- the deletion confirmation page is noindex;
- the root SPA remains noindex;
- sitemap excludes the confirmation route and application root.

## Deployment behavior

- Vercel has explicit rewrites for generated public route documents before the private SPA fallback.
- Express static hosting serves the generated route documents and applies `X-Robots-Tag: noindex, nofollow` to every non-allowlisted path and API.
- Firebase Hosting serves generated static files before its SPA rewrite; verify this behavior in the Firebase deployment if Firebase Hosting is used.
- Public canonical URLs must continue to be derived from `LEGAL.appUrl`; do not add a second hard-coded production domain.

## Important SEO work not fabricated in this PR

There is no public product marketing landing page in the current route architecture. The root is the CRM/login entry point and is intentionally noindex. Legal documents are not a substitute for a search-focused product website.

A separate content/product decision is required before implementing:
- a public product landing page with verified positioning and value propositions;
- real feature/solution pages and audience-specific search intent;
- original screenshots or approved social preview artwork;
- verified pricing, customer proof, testimonials, integrations and claims;
- editorial content and internal linking strategy;
- any English-language public page and correct hreflang relationships.

Do not invent product claims, prices, customer logos, ratings, locations, or unsupported integration capabilities to fill these gaps.

## Release verification checklist

- [ ] Run `npm run build` and confirm all generated HTML and crawler artifacts.
- [ ] Run `npm test`, `npm run typecheck`, `npm run typecheck:server`, and `npm run lint`.
- [ ] Verify deployed response headers: public legal routes must not receive noindex; private app routes and APIs must.
- [ ] Fetch each public URL and confirm its title, description, canonical, OG/Twitter metadata, JSON-LD and HTTP status.
- [ ] Fetch `/robots.txt` and `/sitemap.xml` from the deployed domain.
- [ ] Verify root, login and representative private routes remain noindex.
- [ ] Submit the sitemap in Search Console only after confirming the canonical hostname is the intended production domain.
- [ ] Recheck canonical hostname and HTTPS redirects after deployment.
