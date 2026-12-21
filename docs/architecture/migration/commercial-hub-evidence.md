# Commercial Hub migration evidence

Issue [#234](https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/issues/234) tracks the P4 Websites and pricing migration. Its route branch is stacked on the current Market Research parent, PR [#230](https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/pull/230); keep the PR draft until the parent stack and acceptance evidence are ready.

## Route and ownership mapping

| Legacy surface | Next.js destination | Owner | Migration coverage |
| --- | --- | --- | --- |
| Website delivery kit and quote builder | `/websites` | Commercial Hub | Tier, stack, discipline, builder and add-on selection; prompt generation; price quote and proposal preview |
| Website plan and add-on catalogue | `/websites/pricing` | Commercial Hub | Published pricing, plan edits, add-on edits and version history through the existing central API |

The canonical delivery-kit export now lives at `packages/commercial-catalog/kit.export.json`. Both the legacy frontend and Commercial Hub consume the same package, avoiding a second copy of price, prompt, and delivery-kit data. Website pricing contracts and shared add-on formatting helpers are exported by `@aqar/commercial-catalog/types`.

Commercial Hub uses the shared auth, API client, UI, i18n and design-token packages. Client-side route gates provide navigation feedback; authorization and tenant scoping remain the central API's responsibility. The app does not add a parallel pricing store or a second backend.

## Verification

- Commercial Hub typecheck passed.
- Commercial Hub Vitest passed: 7 files, 30 tests.
- Legacy website regression Vitest passed: 5 files, 25 tests.
- Next.js Webpack production build passed and emitted `/websites` and `/websites/pricing`.
- Root TypeScript check passed, including the temporary legacy type re-export.
- Workspace package-boundary check passed across 19 packages.
- Documentation check passed across 177 Markdown files.

Browser parity against a real authenticated workspace, price-save/history behavior against the deployed API, keyboard and screen-reader review, locale switching, and rollback have not been verified. Keep the PR draft until those checks and the stacked migration gates are complete.
