# Issue Tracker: GitHub Issues

Issues for this repository live in GitHub Issues.

- **Repository:** `Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full`
- **Issues:** https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/issues
- **Pull requests:** https://github.com/Mostafa-SAID7/Aqar-CRM-Eg-Lead-Gen-Full/pulls
- **CLI:** Use `gh` from a checkout of this repository. Confirm the target with `gh repo view --json nameWithOwner` before the first issue write in a session.
- **PRs as a request surface:** no. Implementation requests belong in Issues; PRs are review/delivery artifacts.

## Conventions

- Create issues with `gh issue create`; read with `gh issue view`; list open work with `gh issue list`.
- Use native GitHub issue dependencies for blocking relationships where available. Otherwise record `Blocked by: #<n>` in the child issue body.
- Use native GitHub sub-issues for parent/child work where available. Otherwise include `Part of #<n>` and maintain the parent task list.
- Keep one independently reviewable behavior change per implementation issue/PR.
- Include acceptance criteria, affected domain/API/data boundaries, security implications, and test evidence in implementation issues.
- Do not create duplicate issues for an existing PR review finding; first search open and recently closed Issues and PRs.
- Never put credentials, production PII, raw access tokens, or private customer research in issue bodies or comments.

## Wayfinding operations

The `wayfinder` map and tickets are GitHub Issues.

- **Map:** one issue labelled `wayfinder:map`; it contains Destination, Notes, Decisions so far, Not yet specified, and Out of scope.
- **Child tickets:** native GitHub sub-issues of the map where enabled. Each has one `wayfinder:<type>` label: `research`, `prototype`, `grilling`, or `task`.
- **Blocking:** use native GitHub issue dependencies. A ticket is startable only when it has no open blockers.
- **Claim:** assign the issue to the driving developer before doing research or implementation.
- **Resolve:** comment with the decision/evidence, close the ticket, then add a concise linked decision pointer to the map.
- **No duplicate tracker taxonomy:** inspect existing labels before creating `wayfinder:*` labels. Do not apply triage labels to Wayfinder decision tickets.

The five requested skills do not include `triage`; therefore no triage-label vocabulary or new triage labels are configured here.
