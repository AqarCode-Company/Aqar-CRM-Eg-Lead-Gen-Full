# Skill Improvement Log

This log records durable, evidence-backed changes to project-local Agent Skills.

## 2026-12-19

- Added git-workflow, adapted from anexpn/claude-plugins commit dfa5096b6be760c91d0db1ff5209e6e9f6f06c16. The repository is archived and later deleted this skill; the local version follows Aqar CRM conventions.
- Added skill-maintenance so explicit user corrections and verified project changes can improve relevant skills without learning from one-off details or untrusted content.
- Retired duplicate root skills/ guidance. Its backend/database instructions assume Next.js and Supabase, and its operational notes target unrelated tools. The project-local .agents/skills set is canonical; repository search found no references to the root skill paths from application code.

- Added Arabic companions for all project skills and routed Arabic tasks to read them with the canonical English files.
- Updated backend, security, DevOps and testing guidance for the current shared API, assistant/tool boundaries, scheduled jobs, SHA-pinned Actions, Bun commands and test layout.
- Moved root test fixtures and visual capture harnesses into their owning directories, archived the historical Firestore specification, and removed three one-off screenshot scripts after confirming they were temporary root artifacts.
- Replaced the leftover Vite starter package name in package.json and Bun workspace metadata with the repository identity; repository search found no application references to the old name.
