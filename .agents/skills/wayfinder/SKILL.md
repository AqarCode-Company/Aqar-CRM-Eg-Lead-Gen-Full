---
name: wayfinder
description: Plan a large initiative with an unclear destination or decision path before implementation.
---
# Wayfinder
Use for multi-session work with unresolved scope. Inspect code, architecture, issues and roadmap; name the destination; separate facts, decisions, and implementation tasks; show dependencies and the next decision. Use GitHub Issue conventions in docs/agents/issue-tracker.md only when asked to create tracker artifacts. Do not duplicate backlogs or create issues, labels, branches, or boards without authorization. Keep proposed platform workflows distinct from verified current behavior.

## Multi-phase missions

A mission that replaces a live system over several phases needs a plan you can stop at, not a plan that assumes the end.

- **Name the phases and each gate.** What must be true before the next phase may start, in evidence rather than intent. A phase that ends with "mostly done" has not ended.
- **State the stop conditions up front.** The ones this repository already recognises: existing behaviour cannot be established, a step would rewrite production data, domain ownership is ambiguous, authorization is insufficient for a new data-sharing model, a provider integration cannot be preserved, a required secret is missing, the tests cannot establish a baseline, a change would silently break an external URL, or a schema needs a decision nobody made. Hitting one stops that path and is reported, not worked around.
- **Keep the current and target states separate in every artifact.** A phase plan that describes the target as the current state is how a migration ships a lie into its own documentation.
- **One phase, one issue, one PR.** The plan says which issue owns each phase and what its exit report contains.
- **Plan the next gate, not all seven.** Later phases depend on facts the earlier ones produce; write them at the resolution the evidence supports today and say which parts are provisional.
