# Label taxonomy

Issues and pull requests are labelled on three independent axes, so one filter answers "what kind of change is this", "where does it land" and "how big is it" without a label for every combination. The names are namespaced `axis: value`, the same shape as the `size:*` labels this repository already used and the `wayfinder:*` labels in [issue-tracker.md](issue-tracker.md).

| Axis | Labels | Applied by |
|---|---|---|
| Type | `type: bug`, `type: feature`, `type: docs`, `type: chore` | `.github/workflows/pr-labeler.yml`, from the conventional-commit prefix in the pull request title |
| Area | `area: frontend`, `area: backend`, `area: database`, `area: security`, `area: devops`, `area: accessibility`, `area: integrations` | `actions/labeler` in the same workflow, from `.github/labeler.yml` and the changed paths |
| Size | `size:XS`, `size:S`, `size:M`, `size:L`, `size:XL`, `size:XXL` | `.github/workflows/pr-labeler.yml`, from the changed lines in the diff |

A pull request carries several area labels when it spans several areas, which is normal. A documentation-only pull request carries `type: docs` and no area label.

## Size thresholds

| Label | Changed lines |
|---|---|
| `size:XS` | 0-9 |
| `size:S` | 10-29 |
| `size:M` | 30-99 |
| `size:L` | 100-499 |
| `size:XL` | 500-999 |
| `size:XXL` | 1000 or more |

The count is additions plus deletions over the pull request's files, leaving out lockfiles (`bun.lock`, `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`), `dist/`, `build/`, `coverage/` and minified files, because generated content says nothing about how much review a change needs. The thresholds match the descriptions in [`.github/labels.json`](../../.github/labels.json).

## Source of truth

[`.github/labels.json`](../../.github/labels.json) holds the name, colour and description of the seventeen labels this repository owns. [`.github/workflows/labels.yml`](../../.github/workflows/labels.yml) applies that file on every push to `main` that changes it, and on manual dispatch:

1. It renames the labels in the `renames` map in place, so a label already on open and closed issues and pull requests keeps its history.
2. It creates the labels that are missing and updates the colour and description of the rest.

It never deletes a label. Labels this repository does not own are therefore untouched:

| Owner | Labels |
|---|---|
| Dependabot | `dependencies`, `javascript` |
| Issue tracker | `wayfinder:map`, `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling`, `wayfinder:task` |
| GitHub triage defaults | `good first issue`, `help wanted`, `question`, `duplicate`, `invalid`, `wontfix` |

## Changing the taxonomy

1. Add or edit the label in `.github/labels.json`, and add its path rules to `.github/labeler.yml` when it is an area label.
2. Push to `main`. The workflow applies the change; check its run log for the `created`, `updated` and `renamed` lines.
3. Update this file and the PR labels row in [devops-automation-status.md](devops-automation-status.md).

## Behaviour and limits

- Labels are only added, never removed (`sync-labels: false` in the labeler step), so a label a reviewer applied by hand always survives.
- The size label is recomputed on every push, so a pull request that grows or shrinks moves to the right label instead of keeping a stale one. It replaces only a `size:*` label this workflow applied itself: when a person or another app set the label, the workflow leaves it and says so in the log. The CodeAnt review app currently labels `size:*` on this repository, so in practice it wins there and the step is what keeps the axis covered if that app is removed.
- The type label comes from the title. A title with no conventional-commit prefix gets no type label and the workflow says so in its log instead of failing; a reviewer sets it.
- Pull requests from forks are skipped, because a public repository gives them a read-only token. A maintainer labels them by hand, or an admin allows `pull_request_target` or configures a scoped GitHub App token.
