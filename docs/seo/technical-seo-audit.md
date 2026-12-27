# Technical SEO

The product is an authenticated workspace, so search engines are kept out of everything except the
public legal pages, which live in `apps/crm-sales`.

| Address | Indexed |
| --- | --- |
| `/privacy-policy`, `/terms`, `/data-deletion` | Yes |
| `/data-deletion/confirmed` | No: it confirms one person's request |
| Everything else, in every application, and the API | No |

## Where each part is

- `apps/crm-sales/app/robots.ts` and `sitemap.ts` write `/robots.txt` and `/sitemap.xml`. The sitemap lists the three indexed pages only.
- Every application's root layout sets `noindex, nofollow`; a legal page overrides it in its own `metadata`.
- `server.ts` and the Worker send `X-Robots-Tag: noindex, nofollow` with every answer.
- The public address comes from `LEGAL.appUrl` in `packages/ui/src/legal/legalConfig.ts`. Do not write a second one.

## After a deployment

- [ ] `/robots.txt` and `/sitemap.xml` answer on the deployed host, with that host in them.
- [ ] The three legal pages carry no `noindex`, and the sign-in page and the confirmation page do.
- [ ] The host in `LEGAL.appUrl` is the one people use, before the sitemap goes to Search Console.

There is no public product page. Building one is a product decision: it needs verified claims, prices
and customer proof, none of which may be invented.
