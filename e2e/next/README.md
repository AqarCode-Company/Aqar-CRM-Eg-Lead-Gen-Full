# The Next.js runtime harness

A real browser, against the real Next.js runtime, in CI: one journey per app through the migrated
screens, and visual baselines for the screens those journeys touch.

```bash
# CI: the `next-runtime` job in .github/workflows/e2e.yml - on a pull request that
#     touches its paths, nightly, and on demand.
# Locally, against a throwaway stack:
scripts/rig-up.sh                    # Postgres, schema, Auth emulator, seeded workspace, API
pnpm exec playwright test --config e2e/next/playwright.config.mjs
```

Playwright starts the API (`tsx server.ts`, port 3000) and one `next dev` per app under test itself,
seeds each app's fixed workspace in `global-setup.mjs`, and closes everything when the run ends. The
one thing it does not start is the Auth emulator, which needs its own session; `scripts/rig-up.sh`
starts it locally and the workflow starts it in CI.

## Which apps

| App | Port | What its journey proves |
| --- | --- | --- |
| `apps/market-research` | 3100 | The most complete journeys of the seven: eight competitor routes behind one auth gate, real write paths, and the same token-scoped API every other app uses. |
| `apps/venture-studio` | 3200 | A screen that is a lifecycle rather than a list: ideas move through server-enforced transitions, so a journey here proves a state change reaches the database, not just an insert. |
| `apps/crm-sales` | 3105 | The seeded companies directory, and a company added through the header's quick add. |
| `apps/commercial-hub` | 3104 | A proposal is saved and issued, and the row holds the number the database gave it. |
| `apps/delivery-success` | 3106 | A project with a milestone and a deliverable, all three read back as rows. |
| `apps/solution-studio` | 3103 | A solution is created, edited, moved to review, and given a requirement and a risk. |
| `apps/growth-operations` | 3107 | The reports screen, and a journey for each of imports, campaigns, jobs, matching, channels, social and the assistant, ending in the database. None sends a message, publishes a post or calls a real provider. |

All seven apps have a journey; adding another surface is a spec and, for a visual one, a baseline.

## What it covers

| Spec | What it proves |
| --- | --- |
| `specs/competitors.journey.e2e.mjs` | Signed out, `/competitors` shows the sign-in form. Signing in lands on the seeded directory. Adding a competitor through the dialog commits, opens the record's own route, and the row is read back out of PostgreSQL under the id the browser navigated to. The directory the user returns to shows that row. |
| `specs/competitors.visual.e2e.mjs` | The seeded directory at 1440x900 and at 390x844, and one seeded competitor record at 1440x900. |
| `specs/competitors.surfaces.e2e.mjs` | Settings, insights, intelligence and compare each render what PostgreSQL holds for the seeded workspace: the directory count, the never-verified count, the open needs and recorded pains, and the two competitors the compare table was asked for. |
| `specs/competitors-import.journey.e2e.mjs` | A table is pasted into `/competitors/import` and committed. The two named rows are in PostgreSQL, the row without a name is not, and nothing is written before the confirmation. |
| `specs/growth-operations.monitoring.journey.e2e.mjs` | A workflow started at `/workflows` is still listed after a reload, can be paused, resumed and cancelled, and then sits under cancelled. The outgoing messages tab of `/reports` shows a failed message with its reason. Nothing is sent. |
| `specs/research.journey.e2e.mjs` | A research project is created at `/research`. The server refuses to start it before it has a question. A verified finding cites a source of the evidence library, a hypothesis is tested against it, the project concludes and becomes read-only, and its report shows the certainty, the source and the outcome. |
| `specs/website-pricing.journey.e2e.mjs` | A pricing admin changes one plan's price at `/websites/pricing`. The plan and its history row are read back from PostgreSQL, then the plan is restored: it is platform data that no seed resets. |
| `specs/ideas.journey.e2e.mjs` | Signed out, `/ideas` shows the sign-in form. Signing in lands on the seeded ideas. Creating an idea through the dialog writes a draft row; submitting it with the screen's own button moves that row to `submitted` in PostgreSQL, and a reload shows what the row holds. Scoring it from its record then shows both changes on the history tab. |
| `specs/ideas.visual.e2e.mjs` | The seeded ideas list at 1440x900 and at 390x844, and one seeded idea at 1440x900. |
| `specs/shell-sidebar.visual.e2e.mjs` | The shell sidebar's seven sections as they first render, and with a collapsed section opened. |
| `specs/delivery-success.onboarding.journey.e2e.mjs` | A project's onboarding starts from the usual steps, steps are settled and added, and the rows are read back from PostgreSQL apart from the qualification criteria. |
| `specs/{crm-sales,commercial-hub,delivery-success,solution-studio,growth-operations}.journey.e2e.mjs` | One journey per app, described in the table above. |
| `specs/growth-operations.imports.journey.e2e.mjs` | A small CSV is checked, imported and undone: the new company and its contact go, and the updated company is back as it was. An import refused half way is recorded as failed and can be undone. |
| `specs/growth-operations.campaigns.journey.e2e.mjs` | A draft is saved with its targets, reopened and approved. An audience over the limit is refused, not cut. |
| `specs/growth-operations.jobs.journey.e2e.mjs` | A run is queued, worked to the end and counted; a second one is stopped. Every seeded site is a reserved `.example` address. |
| `specs/growth-operations.matching.journey.e2e.mjs` | A pasted work post is scored and accepted from the keyboard, and the choice is stored. |
| `specs/growth-operations.channels.journey.e2e.mjs` | A listing is added and its booked night shows on the calendar. |
| `specs/growth-operations.social.journey.e2e.mjs` | A post is scheduled on the right day in the account's timezone, then stopped before its time. |
| `specs/growth-operations.assistant.journey.e2e.mjs` | With the provider stubbed, a proposed change is written only after it is approved. |
| `specs/every-app.journey.e2e.mjs` | In English, five applications read left to right, translated, inside the page and by keyboard; the other two have their own English journey. In all seven, a failed read is said on screen, and a second account sees nothing of the first one's, even at the record's address. |
| `specs/every-app.visual.e2e.mjs` | One screen of every application at 1440x900 in English, and in Arabic for the five that ideas and competitors do not cover. |
| `specs/shared-header.journey.e2e.mjs` | The reminders bell, the record search and quick add work from an application that owns none of the records, and lead to CRM & Sales. |
| `specs/growth-operations.english.journey.e2e.mjs` | The seven screens above in English: left to right, translated, nothing off the side, and Tab lands on a visible control. |

The writing journeys end in the database. A test that stops at "the screen shows the new value" proves the
optimistic update, not the product: the write can be rejected, the proxy can drop it, and the screen
still looks right. The ideas journey goes one step further than the competitor one, because a
transition is the part of that screen that can be wrong while every row still exists.

## Determinism

Every one of these is a decision, not a default:

| Input | Fixed to | Where |
| --- | --- | --- |
| Workspaces | one per app: `e2e-next-market-research`, `e2e-next-venture-studio`, created in the Auth emulator with that `localId` | `lib/config.mjs`, `lib/workspace.mjs` |
| Seed data | `scripts/seed-dev-workspace.mjs` against that workspace, run before every spec | `lib/workspace.mjs` |
| Timestamps | every timestamp the seed writes, pinned to `2026-01-15T09:00:00Z`; ideas one hour apart so the list order is fixed too | `lib/workspace.mjs` |
| Viewport | 1440x900 desktop, 390x844 phone, pixel ratio 1 | `playwright.config.mjs` |
| Locale / timezone | `ar-EG` / `Africa/Cairo` | `playwright.config.mjs` |
| Motion | `reducedMotion: reduce`, plus Playwright's `animations: 'disabled'` and `caret: 'hide'` | `playwright.config.mjs` |
| Text rasterisation | no hinting, no LCD sub-pixel colour, no sub-pixel positioning, sRGB | `playwright.config.mjs` |
| Fonts | the self-hosted IBM Plex files, awaited via `document.fonts.ready` before capture | `lib/session.mjs` |
| Chrome chrome | the dev server's floating indicator is off while the harness runs | each app's `next.config.ts` |
| Browser | Chromium, pinned by `@playwright/test` in `pnpm-lock.yaml` | `package.json` |
| App origin | `E2E_APP_ORIGIN` when the repository declares one, otherwise the per-app port | `lib/config.mjs` |

The seed writes `now() - n days`; a date that moves is a baseline that fails tomorrow, so the harness
pins the timestamps of the tables these screens read. `last_verified_at` is left null on purpose -
"never verified" is the state the seeded directory is meant to show.

## The baseline rule

**A baseline is never regenerated to make a failing run pass.** A screenshot that changed is one of
two things, and both are work:

* a real visual change - then the diff is reviewed in the pull request, and the new baseline is
  committed in the same commit that explains the change;
* flakiness - then the cause is fixed: a font that had not loaded, an animation that had not
  settled, a date that was not pinned.

`updateSnapshots` is `none` in the config, so a missing baseline fails the run instead of quietly
becoming the truth. `retries` is `0`, for the same reason: a retry turns a flake into a green tick
and hides the thing this harness exists to catch.

The only sanctioned way to write a baseline is the deliberate one, and because a baseline rendered on
a developer's machine is a baseline that fails in CI, the canonical way is the workflow's
`update_baselines` input:

```bash
# Runs on the runner, in the same Chromium that will compare next time, and uploads the images.
# Committing them is a separate commit that says which visual change it accepts.
gh workflow run e2e.yml --ref <branch> -f update_baselines=true
```

A local run can do the same thing, and the rule is the same - every changed image is explained in
the commit:

```bash
pnpm exec playwright test --config e2e/next/playwright.config.mjs --update-snapshots
git diff --stat e2e/next/baselines
```

## Tolerance

`threshold: 0.2` and `maxDiffPixelRatio: 0.002` (`playwright.config.mjs`). A pixel may differ by up
to 0.2 of the colour scale, which absorbs anti-aliasing on glyph edges, and up to 0.2% of the image
may differ at all - about 2600 pixels of a 1440x900 capture. The number was measured, not guessed:
two consecutive runs of the same head on the runner differed by 1426 pixels (0.11%), every one of
them inside table-body text, which is sub-pixel positioning rather than a visual change. Anything
larger than the stated tolerance is a change to review. Nothing is masked: a masked region is a
region no longer under regression.

Text rasterisation is pinned in the browser as well - no hinting, no LCD sub-pixel colour, no
sub-pixel positioning, one colour profile - so the same page draws the same pixels on every runner.

## Locators: the landmark by id, never by tag

`page.locator('main')` is a strict-mode locator, and Playwright resolves it once: two matches fail
immediately instead of being waited out. Two `<main>` elements is not a bug in an app here -
`app/loading.tsx` is a route-level fallback and it sits *above* `(app)/layout.tsx`, so while a
streamed navigation is in flight its bare `<main>` is still in the document next to the shell's
`<main id="crm-main">`, and a locator resolved inside that window sees both.

That is what turned run 171 (7d5c25d, #431) red on a page that was correct:

```
Error: expect(locator).toBeVisible() failed
Locator: locator('main')
Error: strict mode violation: locator('main') resolved to 2 elements:
    1) <main>…</main>
    2) <main id='crm-main' tabindex='-1' class='crm-shell-scroll crm-scroll-content'>…</main>
```

The other 18 tests on that head passed, the branch changed no crm-sales file, and the run started
four seconds later on another head was green. So the rule is mechanical, and `scripts/check-harness-locators.mjs`
enforces it before the job installs anything: assert `#crm-main`. The id is the shell's own landmark
(`ShellFrame`, `mainId`), which is also the stronger assertion - it says the shell rendered, not
that some `<main>` somewhere is visible.

After opening a route, wait with `waitForShell` from `lib/session.mjs`, not `toBeVisible`: while a
streamed route is being revealed, the id itself is in the document twice, one copy hidden.

## What this does not cover yet

* Mobile gestures, and a phone-sized image of any screen but Ideas and Competitors.
* The production build. These apps run with `next dev`, because a production build refuses a local
  sign-in emulator. `scripts/verify-next-locale-smoke.mjs` starts every production build in `ci.yml`.
* A required check. The job runs on pull requests that touch its paths, but the ruleset does not
  require it, so a red run does not block a merge by itself.
