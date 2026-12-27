# Package Versioning Policy

**Status:** current. Verified against `main` at `7aa1577` on 2026-12-24, with twelve packages under
`packages/`. It covers how the workspace packages are versioned and consumed, and how the
repository is released; it does not cover the
deployment, which `docs/deployment/overview.md` owns, or the phase gate, which
`docs/architecture/general-plan.md` owns.

## The policy in one paragraph

Every package under `packages/` is internal to this repository. It is `private: true`, it stays at
version `0.0.0`, it is consumed through the `workspace:*` protocol, and it is versioned by the
repository's own history rather than by a release. There is no release pipeline for packages, no changelog per
package, and no publish step: adding one before a package has an external consumer would be
machinery maintained for nobody.

## What a package must declare

| Field | Value | Why |
|---|---|---|
| `name` | `@aqar/<capability>` | The scope is how the boundary check and every import find it |
| `version` | `0.0.0` | Nothing is published, so nothing has a released version |
| `private` | `true` | A publish of an internal package is an accident, not a release |
| `exports` | an explicit map | A package's public surface is stated, never inferred from its file tree |
| `README.md` | what it owns, what it exports, how an app consumes it, what it does not do | The four questions a reader has before importing it |
| `@aqar/*` dependencies | `workspace:*` | A version range on a workspace package is a second, unenforced source of truth |

`node scripts/check-package-contract.mjs` checks all six, and `tests/package-contract.test.ts` proves
the check fails on a package that breaks the policy and that it is looking at this repository's
packages rather than an empty directory.

## How a change moves through the workspace

- **Inside the repository, a change is one pull request.** A package change and its consumers land
  together, because nothing is published in between and the type checker sees both. The compile is the
  contract: a breaking change is one that does not typecheck.
- **A package change ships before an app moves to it when the shape is breaking.** The workspace
  architecture skill states the order: publish the new shape, then move the consumer in its own
  change, keeping the old shape alongside until every consumer has moved. A contract change and seven
  app rewrites are never one unreviewable step.
- **A new package states its second consumer.** A package exists to be shared. If the second consumer
  cannot be named, the code is a folder inside the one app that needs it.
- **A dependency goes where it is imported**, in that package's own `package.json`, and the lockfile
  change is committed in the same pull request. `pnpm install --frozen-lockfile` is the gate.

## When this policy would change

Two events would, and neither has happened:

1. **A package gains a consumer outside this repository.** It then needs a published version, a
   semver policy of its own, and a release step. That is a decision record of its own, not an edit to
   this page.
2. **A package is consumed by a deployable that pins it.** Today the deployable is this repository, so
   the lockfile is the pin. A separate deployment of a package would need versions, and the decision
   would say which ones.

Until then, a version number other than `0.0.0` in `packages/` is a mistake: the guard fails on it,
and the fix is to set it back rather than to invent a release.

## Repository releases

The repository as a whole is released, and the Git tag is the only place its version is written.
Package manifests stay at `0.0.0`, so there is no second number to keep in step.

| Tag | Meaning |
|---|---|
| `v2.0.0` | The start of the v2 line, 2026-12-27, released while the migration in [#200](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/issues/200) continues (D-015) |
| `v2.0.N` | The next step of the v2 line. It can carry features until [#200](https://github.com/AqarCode-Company/Aqar-CRM-Eg-Lead-Gen-Full/issues/200) closes (D-019); after that, fixes only |
| `v2.N.0` | New features |
| `v3.0.0` | An upgrade that needs manual work beyond the normal migrations |
| `-beta.N`, `-rc.N` | A pre-release of the version it precedes. GitHub marks it as a pre-release |

To release:

1. Write `docs/releases/<tag>.md`, add the version to `CHANGELOG.md` in two or three lines with a link to it,
   and merge both. A final version needs it; a pre-release can go out
   with GitHub's generated list alone.
2. Wait for CI on that `main` commit, then run the **Prepare GitHub release** workflow with the tag.
3. Read the draft and publish it. Publishing deploys nothing and applies no migration.

A published tag is never moved or reused. A mistake is corrected by the next number.

## What this policy deliberately does not do

- It does not add a changelog or release workflow per package, or a changesets tool. Those serve
  published packages; none of these are published.
- It does not version the seven apps. Each deploys from `main` as it is, so the commit that
  `/health` reports is its version.
- It does not replace `check:boundaries`. That check enforces the import direction; this one enforces
  how a package is declared and documented.
