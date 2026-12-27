# Bun to pnpm Reference Sweep

> **Consolidated from the parallel sweep PR.** This classification was produced on `instinct/202-bun-to-pnpm-sweep` (PR #206) and is preserved here when that duplicate PR was consolidated into the implementation PR #208. It is evidence about the references, not a second migration.

- **Inspected ref:** `main` @ `2c77acb219a660aea22fa76d1b896aa0d2052818`
- **Ticket:** #202 (Phase 1). This document is evidence only: it changes nothing.
- **Method:** case-insensitive word-boundary search for `bun`, `bunx`, `bunfig`, `oven-sh` across every tracked file including hidden directories, excluding the lockfile body and binary assets. **139 matches in 46 files**, of which 96 are documentation and 18 are agent-skill instructions. Every match is classified below, with what it becomes under pnpm.
- **Companion records:** the [risk register](./risk-register.md) (R-01) and the [business-journey baseline](../architecture/frontend-business-journey-baseline.md). The Phase 0 pull request (#205) called the second one `existing-behaviour-baseline.md`; it never reached `main` under that name.

## 1. What Bun is used for here

**Bun is a package manager and task runner. It is not a runtime in this repository.**

| Question | Evidence | Answer |
|---|---|---|
| Does any code call a Bun API? | no `Bun.` reference outside a prose sentence in `CONTRIBUTING.md`; no `bun:test`; no `bunfig.toml` | no |
| What runs the server? | `package.json`: `"dev": "tsx server.ts"`, `"start": "NODE_ENV=production tsx server.ts"` | Node (via `tsx`) |
| What runs the scripts? | every script under `scripts/` and `e2e/journey.mjs` is plain Node ESM (`node ...` in its own usage comment) | Node |
| What runs the tests? | `vitest run` | Node |
| What builds? | `vite build` plus two Node post-steps | Node |
| What installs? | `bun install --frozen-lockfile` (CI, contributor docs) | Bun |
| What runs npm-script tasks in CI? | `bun run <script>` (24 lines across four workflows) | Bun |
| What audits? | `bun audit --audit-level=high` (one `package.json` script, called by CI) | Bun |

So the migration surface is **install, script invocation, audit, and the lockfile**. Nothing in application code depends on Bun, and no runtime swap is required.

## 2. Every non-documentation reference, classified

| File:line | Reference | Category | What it becomes under pnpm |
|---|---|---|---|
| `package.json:33` | `"audit:deps": "bun audit --audit-level=high"` | package manager (audit) | `pnpm audit --audit-level=high`; coverage must be verified, not assumed (see §4.2) |
| `.gitignore:13-15` | comment "installs with bun (bun.lock)"; `package-lock.json` ignored | package manager (documentation inside config) | comment rewritten; `pnpm-lock.yaml` must be **committed**, and must not be added to the ignore list |
| `.github/dependabot.yml:3` | `package-ecosystem: bun` | CI | `package-ecosystem: npm` — GitHub's supported-ecosystems table maps pnpm to the `npm` ecosystem identifier (v7–v12), and states that Bun's text `bun.lock` is supported from 1.1.39 (verified at docs.github.com, 2026-12-21) |
| `.github/labeler.yml:57` | `"bun.lock"` in the `area: devops` path rule | CI | add `pnpm-lock.yaml` (and keep `bun.lock` until it is deleted) |
| `.github/workflows/pr-labeler.yml:84` | size-exclusion regex already lists `pnpm-lock.yaml` | CI | no change needed; the lockfile is already excluded from size labels |
| `.github/workflows/ci.yml:57-63` | `oven-sh/setup-bun@0c5077e… # v2`, `bun-version: 1.4.5`, `bun install --frozen-lockfile` | CI | `pnpm/action-setup` (pinned SHA, explicit version) + `actions/setup-node` with `cache: pnpm`; then `pnpm install --frozen-lockfile` |
| `.github/workflows/ci.yml:68,73,77,80,89,95,109,114,117,143,146` | `bun run <script>` ×11 | CI | `pnpm run <script>` (or `pnpm <script>`). **Correction (verified by CI run 50692443718):** unlike npm, pnpm forwards a literal `--` to the script, so the separator is omitted when passing vitest flags. |
| `.github/workflows/db-migrations.yml:64-78` | setup-bun + `bun install` + `bun run db:migrate:dry` / `db:migrate` | CI | same substitution; this workflow touches production, so it moves **last** |
| `.github/workflows/e2e.yml:31-42` | setup-bun + `bun install` (also uses `actions/setup-node@… # v7.2.0` at line 37) | CI | keep `setup-node` (it is already needed for Chrome-driving Node work), add `pnpm/action-setup` |
| `.github/workflows/a11y-browser.yml:35-41,69` | setup-bun + `bun install` + `bun run audit:a11y` | CI | same substitution |
| `scripts/a11y/audit.mjs:23` | usage comment: `# or: bun run audit:a11y` | documentation (inside code) | `pnpm run audit:a11y` |
| `scripts/audit-tenant-integrity.mjs:6` | usage comment: `bun run audit:tenant-integrity` | documentation (inside code) | `pnpm run audit:tenant-integrity` |
| `scripts/generate-api-contract.mjs:131` | **generates** the line `` `bun run contract:api` `` into the contract markdown | documentation, generated | change the generator, then regenerate `docs/architecture/api-contract.md`; otherwise the contract keeps telling readers to use Bun |
| `e2e/journey.mjs:15` | usage comment: `# or: bun run test:e2e` | documentation (inside code) | `pnpm run test:e2e` |
| `README.md:103,114` | prerequisite "Node.js 20+ (or Bun)"; `bun install --frozen-lockfile` | documentation (live instructions) | pnpm prerequisite, `corepack enable`, `pnpm install --frozen-lockfile` |
| `CONTRIBUTING.md:13,20,21,42,69` | "Node.js 20 or newer, or Bun"; `bun install --frozen-lockfile`; "or, without Bun"; "`npm run` or `bun run`"; the `audit:deps` row | documentation (live instructions) | pnpm-only instructions; the "without Bun" alternative disappears |

Four workflows carry the Bun setup: `ci`, `db-migrations`, `e2e`, `a11y-browser`. `codeql`, `labels`, `release` and `skills-index` contain no Bun reference and do not change.

## 3. Documentation and skill references (no code impact, but they instruct people and agents)

| Area | Files | Count | Category |
|---|---|---|---|
| Live developer documentation | `docs/development/setup.md` (2), `docs/deployment/overview.md` (1), `docs/development/e2e.md` (2), `docs/database/backup-restore.md` (2), `docs/architecture/api-contract-conventions.md` (3), `docs/agents/devops-automation-status.md` (2) | 12 | documentation, must change with the migration |
| Agent skills | `.agents/skills/testing-quality/SKILL.md` + `SKILL.ar.md` (4+3), `.agents/skills/database-testing/SKILL.md` + `SKILL.ar.md` (4+4), `.agents/skills/devops-vercel/SKILL.md` + `SKILL.ar.md` (2+1) | 18 | agent instructions — ticket #204, not #202 |
| Generated index | `docs/agents/skills-index.json`, `docs/agents/skills-index.md` | 2 | generated from the skills; regenerates with them |
| Historical records | `docs/reports/phase-0-acceptance-report.md` (16), `docs/architecture/current-state-assessment.md` (8), `docs/pr/*` (9), `docs/database/{discovery,skills-coverage,skill-validation,progress-report,documentation-register}.md` (7), `docs/security/{historical-data-integrity-audit,backend-tenant-write-remediation}.md` (2), `docs/competitor-*.md` (4), `docs/domain/website-pricing.md` (1) | 47 | historical — leave as written; these describe the repository as it was |
| This migration set | `docs/migration/risk-register.md`, and a baseline that is now `docs/architecture/frontend-business-journey-baseline.md` | 3 | Phase 0 record; updated only when the migration actually happens |

The three skills that tell agents to use Bun are the practical hazard: until #204 lands, an agent reading `testing-quality` will keep emitting `bun run …` commands in new work. That is a documentation-order dependency, not a build problem.

## 4. What would break if this were changed blindly

### 4.1 The SheetJS tarball

`package.json` resolves `xlsx` from a URL, not the registry:

```
"xlsx": "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz"
```

`bun.lock` pins it with an integrity hash (`sha512-oLDq3jw7AcLqKWH2AhCpVTZl8mf6X2YReP+Neh0SJUzV/BdZYjth94tG5toiMB1PPrYtxOCfaoUCkvtuH+3AJA==`). Under pnpm the specifier stays the same, but the resolved package must be **the same bytes**: verify the integrity recorded in `pnpm-lock.yaml` matches this hash before accepting the new lockfile. A registry substitution or a different tarball build would change spreadsheet parsing behaviour in imports with no test failing until a real file is parsed.

### 4.2 The audit step, and a documentation conflict about it

- `ci.yml` runs `bun run audit:deps` as a gate today (line 68), and `CONTRIBUTING.md` describes it as one.
- `docs/agents/devops-automation-status.md` and `docs/agents/skill-improvements.md` say the full-lockfile audit gate "is deferred until that dependency is fixed" and cite two high advisories in **`xlsx@0.18.5`** (Issue #164), while the manifest and lockfile both resolve **`xlsx@0.20.3`**.

Two things follow. First, the two documents disagree with the workflow about whether the audit is a gate; the workflow is the fact. Second, the advisory note refers to a version the repository no longer uses. Both need reconciling in the same change that touches the audit script, and neither should be "fixed" by weakening the check.

Coverage is tied to the pinned pnpm version: the [pnpm 12.23.0 release notes](https://pnpm.io/blog/releases/12.23.0) state that `pnpm audit` checks tarball, Git, and named-registry dependencies. #202 pins 12.23.0 and `audit:deps` includes an isolated URL-tarball probe using vulnerable `xlsx@0.18.5`; it requires both advisories from Issue #164 to appear. The probe runs outside the workspace and never enters the production lockfile.

### 4.3 The lockfile cannot be converted

`bun.lock` is Bun's own JSON text format (`lockfileVersion: 2`, 1214 lines, **582 entries carrying integrity hashes**). `pnpm import` converts npm/yarn lockfiles; it does not read `bun.lock`. The pnpm lockfile therefore has to be **generated** from `package.json`, which can silently resolve different transitive versions.

Required control: compare the resolved sets and explain every difference. A package-manager switch from Bun JSON to pnpm YAML cannot preserve every resolution automatically; do not describe this result as a package-manager-only change.

#### Resolved graph comparison recorded on PR #208

Compared `bun.lock` from main at `5999cf5a23d3931cbc776e30478e5b971b41ea7b` with `pnpm-lock.yaml` at PR head `8223baef1a681d689df38edd287c9b618eea250e`. Manifest ranges and direct dependency specifications stayed unchanged.

- Direct in-range updates: `@google/genai` 3.11.0 → 3.12.0, `lucide-react` 1.93.0 → 1.94.0, and `typescript` 7.0.2 → 7.1.2. The matching `@typescript/typescript-*` platform packages also move from 7.0.2 to 7.1.2; the new release includes an Android binary.
- Other single-version transitive updates: `@cacheable/memory` 2.2.0 → 2.2.2; `@cacheable/utils` 2.5.0 → 2.5.2; `@isaacs/nonrecursive-glob-match` 1.1.0 → 1.1.9; `@types/send` 0.17.6 → 1.2.1; `baseline-browser-mapping` 2.11.44 → 2.11.45; `brace-expansion` 5.1.5 → 5.1.6; `cacheable` 2.5.0 → 2.6.0; `caniuse-lite` 1.0.30001834 → 1.0.30001835; `electron-to-chromium` 1.5.508 → 1.5.513; `file-entry-cache` 11.1.5 → 11.1.7; `flat-cache` 6.1.23 → 6.1.25; `immer` 11.2.14 → 11.2.15; `lru-cache` 11.6.0 → 11.6.3; `magic-string` 1.5.0 → 1.5.1; `minimatch` 11.0.13 → 11.0.19; `node-releases` 2.0.69 → 2.0.70; `qified` 0.10.1 → 0.13.4; `qs` 6.16.3 → 6.17.2; `range-parser` 1.2.1 → 1.3.0; `react-redux` 9.3.1 → 9.3.2; `tinyexec` 1.5.1 → 1.6.0; `tldts` and `tldts-core` 7.6.9 → 7.6.10; `victory-vendor` 38.2.0 → 38.2.1; and `ws` 8.23.3 → 8.23.4.
- Multi-version resolution changes: `@opentelemetry/core`, `resources`, `sdk-logs`, and `sdk-trace` retain 3.1.1 and add 3.2.0; `hashery` retains 1.5.1 and adds 3.0.6; `hookified` retains 1.15.1 and changes 2.2.0 to 3.3.0; `react-is` retains 17.0.2 and no longer has 19.3.1.
- The pnpm lock additionally records `pnpm@12.23.0`, `@pnpm/exe@12.23.0`, and their platform executables because the package manager itself is pinned. Old transitive entries for `@emnapi/core`, `@emnapi/runtime`, `@emnapi/wasi-threads`, `@napi-rs/wasm-runtime`, `@tybys/wasm-util`, `@types/mime`, and `@types/use-sync-external-store` do not occur in the pnpm graph. The direct SheetJS URL remains unchanged and its lockfile integrity matches the Bun lock.

These are reviewer-visible graph changes, not direct manifest edits. Exact-head CI verifies frozen installation, dependency audit and its URL-tarball regression probe, type checks, lint, PostgreSQL integration, API contracts, and production build. Passing those gates does not establish byte-for-byte parity with Bun.

### 4.4 Peer dependencies

`docs/development/setup.md` records that npm needed `--legacy-peer-deps` because of an optional peer range between `esbuild` and `vite`. pnpm has no equivalent legacy flag. The pinned pnpm 12.23.0 frozen install passes in exact-head CI without a peer override, so the old conflict did not reproduce. If a future conflict appears, verify the current pnpm setting and put it in `pnpm-workspace.yaml` or use a narrow, reviewed `overrides` entry; pnpm 12 reads only auth, registry, TLS, proxy, and local-address settings from `.npmrc`. Do not apply npm's legacy flag or upgrade unrelated dependencies to hide a conflict. See the [pnpm settings reference](https://pnpm.io/settings).

### 4.5 CI ordering

The documentation, migration-count and skills-index checks run **before** anything is installed (`ci.yml` lines 42–55). They must stay before the install step after the switch, or a lockfile problem will hide a documentation failure. The pnpm setup step belongs where the Bun setup step is, not at the top.

### 4.6 Generated artefacts

- `scripts/generate-api-contract.mjs` writes a Bun command into `docs/architecture/api-contract.md`. Changing the generator without regenerating leaves the docs stale; regenerating without changing the generator keeps the Bun line. Both moves belong in one commit.
- `docs/agents/skills-index.json`/`.md` are generated from the skills. They only change when #204 changes the skills.

### 4.7 Deployment

`vercel.json` now sets `"buildCommand": "pnpm run build"`. Removing `bun.lock` changes Vercel's auto-detected install path, and GitHub CI does not verify Vercel's install behavior. No successful preview deployment is evidenced on PR #208; the normal branch-preview path is not available in the checked-in rollout. Treat Vercel preview/install verification as an outstanding release gate and do not claim that CI alone proves Vercel behavior.

### 4.8 Pinning

`package.json` has no `packageManager` and no `engines` field. Without one, pnpm version drift between a laptop and CI is guaranteed. The switch should add `packageManager: "pnpm@<exact version>"` (and enable corepack in the contributor docs) rather than relying on whatever pnpm is installed.

#### Current Node engine contract on PR #208

The pnpm lockfile resolves packages with stricter engines than the original repository baseline. `@firebase/*` requires Node 24.12+, `jsdom@31.3.0` requires `^22.22.2 || ^24.15.0 || >=26.0.0`, the resolved OpenTelemetry, `hashery`, and `hookified` packages require Node 22.15–22.18+, and Vite 8 requires Node 20.19+ or 22.12+. The supported intersection recorded for this migration is Node 24.15.x or 26.x. The root `engines.node`, contributor setup guides, and all four Node-installing workflows now agree; CI uses Node 26. The [Node.js release schedule](https://nodejs.org/en/about/previous-releases) lists Node 24 and 26 as supported LTS release lines as of the migration review.

### 4.9 Repository metadata

- `.gitignore` ignores `package-lock.json` and `node_modules` twice; `pnpm-lock.yaml` must not be added to it.
- `.github/labeler.yml` names `bun.lock` only; a lockfile-only PR after the switch would lose the `area: devops` label.
- `docs/agents/pr-labels.md` already lists `pnpm-lock.yaml` among excluded lockfiles, so the size labelling is already correct.

## 5. Order of work for #202 (evidence-backed, not implemented here)

1. Pin pnpm (`packageManager`, corepack in docs) and add `pnpm/action-setup` to `ci.yml` only.
2. Generate `pnpm-lock.yaml` from the unchanged `package.json`; diff all 582 pinned entries against `bun.lock`; reject any unexplained difference.
3. Prove `pnpm install --frozen-lockfile` on a clean runner, then run every existing gate unchanged.
4. Switch the remaining workflows, most dangerous last: `a11y-browser` → `e2e` → `db-migrations` (production-touching).
5. Update `package.json` `audit:deps`, then `CONTRIBUTING.md`, `README.md`, `docs/development/setup.md`, `docs/deployment/overview.md`, `docs/development/e2e.md`, `docs/database/backup-restore.md`, `docs/architecture/api-contract-conventions.md`, and the generator in `scripts/generate-api-contract.mjs`; regenerate `docs/architecture/api-contract.md`.
6. Reconcile `docs/agents/devops-automation-status.md` and `docs/agents/skill-improvements.md` with what the audit actually does (§4.2).
7. Switch `.github/dependabot.yml` to `package-ecosystem: npm` and add `pnpm-lock.yaml` to `.github/labeler.yml`.
8. Verify a preview deployment installs with pnpm.
9. Delete `bun.lock` and the `.gitignore` comment **only after** all of the above is green — the mission allows removing obsolete package-manager references only after a successful pnpm migration.
10. Hand the skill and `AGENTS.md` updates to #204; do not edit them from #202.

## 6. What #202 must not do

- No dependency upgrades, no workspace conversion, no Next.js anything (that is #203).
- No deletion of `bun.lock` before the pnpm path is proven.
- No weakening of the audit gate to make it pass.
- No change to the SheetJS specifier.
- No touching of `src/`, `api/`, `db/` or any test.

## 7. Unknowns

| Unknown | Why it matters |
|---|---|
| Whether the audit regression probe passes on the exact #202 CI head | a passing fixture is required to confirm the pinned pnpm gate catches the known vulnerable URL tarball |
| Whether the resolved transitive graph will match Bun's exactly | drift means untested dependency versions in production |
| Whether Vercel's install step honours `packageManager` | a preview deploy is the only way to know |
| Whether the peer-dependency conflict in §4.4 needs a config or a fix | determines whether #202 can stay dependency-neutral |
| Whether Issue #164 is closed | if not, the audit gate is either failing or being ignored today, and nobody should "fix" that by removing the step |
