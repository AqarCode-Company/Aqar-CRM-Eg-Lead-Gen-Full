# Project-local agent skills

The project now maintains repository-specific Agent Skills under .agents/skills and routes them from AGENTS.md. The five workflow skills inspired by Matt Pocock's catalogue are wayfinder, research, prototype, grilling, and domain-modeling.

Read docs/agents/skills-catalog.md for the complete map. Keep GitHub Issues and domain conventions from docs/agents/issue-tracker.md and docs/agents/domain.md. Do not install upstream copies over the tailored versions; review upstream updates and adapt them deliberately. No global installation is required. These project versions do not require background agents or nonstandard tools.

## Upstream references
- Matt Pocock: https://github.com/mattpocock/skills
- Anthropic frontend-design: https://github.com/anthropics/skills/tree/main/skills/frontend-design
- Vercel React/UI skills: https://github.com/vercel-labs/agent-skills
- Neon PostgreSQL: https://github.com/neondatabase/agent-skills/tree/main/skills/neon-postgres
- Sentry security-review: https://github.com/getsentry/skills/tree/main/skills/security-review

The local skills are tailored instructions, not verbatim vendor packages. Update them only after reviewing upstream material and checking the result against Aqar CRM architecture, authorization, database and test workflows.
