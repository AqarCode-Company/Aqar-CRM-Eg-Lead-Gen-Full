# Website pricing

This catalogue is global to the AqarCode marketing site. Being a CRM workspace owner, a reviewer, or an API token with the `admin` scope grants no access to the editor. The website sees only the four public rows; audit entries and editor details stay in the CRM.

## Open the editor

Sign in to CRM with the designated account. In the sidebar, choose **Websites**, then **Edit website pricing**. The direct path is `/websites/pricing`. Pick a tier, edit its Arabic and English names, EGP price, business-day estimate, and included items (one per line in each language). **Save and publish** updates the public catalogue immediately; no website deploy is needed for subsequent edits. **Change history** shows who changed each field, when, and its values before and after.

The delivery kit is a reference snapshot rather than the live price list. SAR and USD are still quoted without published amounts. Services pages do not read the catalogue.

## Initial rollout

1. Apply `0017_website_pricing.sql` to the intended CRM database with `pnpm run db:migrate`. The initial prices and delivery days are the figures already displayed on the public site. There is no production data write in the feature branch.
2. Set `PRICING_ADMIN_UIDS` on the CRM server to the confirmed Firebase UID(s), comma-separated. An unset or empty value grants nobody access. Never put this variable on the public website or prefix it with `NEXT_PUBLIC_`.
3. Deploy the CRM and verify `GET /api/db/website-pricing-public` returns HTTP 200 and all four tiers, with `Cache-Control: no-store`. Confirm the designated account sees the editor and a non-admin cannot access it.
4. Deploy the matching website branch. Run its `test:pricing-live` read-only gate against that endpoint and the website. Change a price only on a staging catalogue when demonstrating the save and audit flow; leave production prices as seeded unless the owner actually changes them.

For rollback, ordinary code rollback does not require dropping the tables; leave them in place to preserve history. A CRM rollback that removes the pricing endpoint requires switching the website back before taking the endpoint away. The migration's `.down.sql` is destructive and is not needed for a code rollback.

### Add-ons

Apply `0022_website_addons.sql` along with the plan migration before deploying the new code. It seeds the thirteen add-ons directly from the kit. Open **Add-ons** on the same pricing screen. Each row has a fixed billing unit. Empty price means quoted separately, never zero. `price_low` from the kit is enforced as the minimum, including at the database; the editor displays the kit range as a reference. The public feed includes names, scope, amount and localized units, but not editor history or price floors. If the kit adds another add-on in the future, import it with a new migration rather than overwriting existing edits.

The quote builder reads published prices before building a quote. It separates project and monthly/annual totals, and lists hourly rates without adding a charge for an unspecified number of hours. A project discount applies only to the project subtotal.
