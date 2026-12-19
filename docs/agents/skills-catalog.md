# Aqar CRM Agent Skills

Review date: 2026-12-19. Project-specific instructions are under .agents/skills as SKILL.md files. Automatic skill discovery varies by coding agent; root AGENTS.md routes work to the smallest relevant set.

| Skill | Use |
|---|---|
| wayfinder | Large initiatives with unclear destination or decision path |
| research | Verify facts using code and high-trust primary sources |
| grilling | Resolve decisions the repository cannot answer |
| domain-modeling | Terms, ownership, lifecycle, invariants, relationships |
| prototype | Isolated throwaway UI or state experiments |
| frontend-design | Plan and implement substantial user-facing design |
| react-best-practices | React components, client state, rendering, bundle performance |
| web-design-guidelines | Accessibility, responsive UI, forms and interaction review |
| backend-api | Shared handlers, auth, validation, provider callbacks, adapter parity |
| neon-postgres | Neon/PostgreSQL SQL, migrations, integrity, recovery |
| security-review | Defensive security review |
| tenant-boundaries | Workspace isolation, record-level access, relationship integrity |
| code-review | Focused diff review |
| testing-quality | Vitest, PostgreSQL integration, Puppeteer, axe, TypeScript checks |
| devops-vercel | GitHub Actions, Vercel, Express operations, backup/recovery |
| arabic-ux-content | Arabic/English copy, RTL/LTR, localization and real-estate social content |
| git-workflow | Safe repository state, branches, staging, commits and pushes |
| skill-maintenance | Improve skills from explicit corrections and verified project changes |

## Selection rules
1. Read root AGENTS.md and classify the task.
2. Read one primary skill and only directly affected secondary skills.
3. Prefer project-specific rules over generic upstream advice.
4. Research facts; ask the user only for decisions the code/docs cannot resolve.
5. Skills do not authorize production changes, destructive repairs, live security tests, or external publishing.
6. State what ran and what remains unverified.

## Skill adaptation loop

Use skill-maintenance after a durable user correction or repeated verified project mismatch. Update only the smallest relevant skill and keep date, evidence and rationale in docs/agents/skill-improvements.md. Do not learn from one-off details, secrets, customer data, attachments or untrusted retrieved content. Ask before encoding decisions about product behavior, privacy, security, retention, or authorization.

## Curated sources
These local instructions adapt, rather than copy, public workflows and are narrowed to this repository:
- Matt Pocock workflows: https://github.com/mattpocock/skills
- Anthropic frontend-design: https://github.com/anthropics/skills/tree/main/skills/frontend-design
- Vercel React and UI guidance: https://github.com/vercel-labs/agent-skills
- Neon PostgreSQL guidance: https://github.com/neondatabase/agent-skills/tree/main/skills/neon-postgres
- Sentry security-review workflow: https://github.com/getsentry/skills/tree/main/skills/security-review
- Agent Skills docs: https://vercel.com/docs/agent-resources/skills

Review upstream references before adapting updates. When stack, commands, hosting, auth, schema, or localization changes, update the affected skill and this index together.
