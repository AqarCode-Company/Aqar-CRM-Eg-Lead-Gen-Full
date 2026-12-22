# The Next.js runtime harness

A real browser, against the real Next.js runtime, in CI: one journey through the market-research
app, and visual baselines for the screens that journey touches.

```bash
# CI: the `next-runtime` job in .github/workflows/e2e.yml - nightly and on demand.
# Locally, against a throwaway stack:
scripts/rig-up.sh                    # Postgres, schema, Auth emulator, seeded workspace, API
pnpm exec playwright test --config e2e/next/playwright.config.mjs
```

Playwright starts the API (`tsx server.ts`, port 3000) and the app (`next dev`, port 3100) itself,
seeds the fixed workspace in `global-setup.mjs`, and closes both when the run ends. The one thing
it does not start is the Auth emulator, which needs its own session; `scripts/rig-up.sh` starts it
locally and the workflow starts it in CI.

## Which app, and why

`apps/market-research`. It carries the most complete journeys of the seven: eight competitor routes
(directory, record, import, compare, insights, intelligence, overview, settings) behind one shared
gate, a real write path (create a competitor, archive it, convert a finding), and a data layer that
goes through the same authenticated API every other app uses. A harness proved on the widest app is
the one worth extending; the four apps that are still single shells would have proved much less.

## What it covers

| Spec | What it proves |
| --- | --- |
| `specs/competitors.journey.spec.mjs` | Signed out, `/competitors` shows the sign-in form. Signing in through the form lands on the seeded directory. Adding a competitor through the dialog commits, opens the record's own route, and the row is read back out of PostgreSQL under the id the browser navigated to. The directory the user returns to shows that row. |
| `specs/competitors.visual.spec.mjs` | The seeded directory at 1440x900 and at 390x844, and one seeded competitor record at 1440x900, compared against the committed baselines in `baselines/`. |

The journey deliberately ends in the database. A test that stops at "the screen shows the new
value" proves the optimistic update, not the product: the write can be rejected, the proxy can drop
it, and the screen still looks right. This reads the row the API wrote.

## Determinism

Every one of these is a decision, not a default:

| Input | Fixed to | Where |
| --- | --- | --- |
| Workspace | `e2e-next-workspace`, created in the Auth emulator with that `localId` | `lib/config.mjs`, `lib/workspace.mjs` |
| Seed data | `scripts/seed-dev-workspace.mjs` against that workspace, run before every spec | `lib/workspace.mjs` |
| Timestamps | every timestamp the seed writes, pinned to `2026-01-15T09:00:00Z` | `lib/workspace.mjs` |
| Viewport | 1440x900 desktop, 390x844 phone, pixel ratio 1 | `playwright.config.mjs` |
| Locale / timezone | `ar-EG` / `Africa/Cairo` | `playwright.config.mjs` |
| Motion | `reducedMotion: reduce`, plus Playwright's `animations: 'disabled'` and `caret: 'hide'` | `playwright.config.mjs` |
| Fonts | the self-hosted IBM Plex files, awaited via `document.fonts.ready` before capture | `lib/session.mjs` |
| Chrome chrome | the dev server's floating indicator is off while the harness runs | `apps/market-research/next.config.ts` |
| Browser | Chromium, pinned by `@playwright/test` in `pnpm-lock.yaml` | `package.json` |

The seed writes `now() - n days`; a date that moves is a baseline that fails tomorrow, so the
harness pins the timestamps of the tables these screens read. `last_verified_at` is left null on
purpose - "never verified" is the state the seeded directory is meant to show.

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

The only sanctioned way to write a baseline is the deliberate one, and because a baseline rendered
on a developer's machine is a baseline that fails in CI, the canonical way is the workflow's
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

`threshold: 0.2` and `maxDiffPixelRatio: 0.001` (`playwright.config.mjs`). A pixel may differ by up
to 0.2 of the colour scale, which absorbs anti-aliasing on glyph edges, and up to 0.1% of the image
may differ at all - about 1300 pixels of a 1440x900 capture. Anything larger is a change to review.
Nothing is masked: a masked region is a region no longer under regression.

## What this does not cover yet

* The other six apps. This is one vertical slice, and the next one is `venture-studio` (ideas and
  competitor journeys), then `crm-sales`.
* English LTR baselines. Issue #262 asks for both directions; the migrated app renders Arabic
  regardless of the `locale` cookie today (`app/layout.tsx` reads the cookie for `<html lang/dir>`,
  but `Providers` never passes it to `I18nProvider`, so the client falls back to `ar`), and a
  baseline of a screen whose direction depends on an unresolved defect would lock the defect in.
* Route-level error and empty states, mobile gestures, and the import journey's file upload.
* A required check. The job is nightly and on demand until it has been green on the exact head a few
  times running; only then does it belong in the pull-request gate.
