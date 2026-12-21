---
name: grilling
description: Surface unresolved product or architecture decisions with focused questions and a recommended default.
---
# Grilling
Investigate facts yourself. Ask only about decisions that materially affect behavior, domain ownership, privacy, permissions, retention, or acceptance criteria. Read code/docs first; present only blocking questions, a recommended answer, and the consequence. Continue independent work. Do not turn a clear routine request into an interview or silently decide security/business policy.

## Decisions that belong to the user

Most gaps are filled from the repository. A few are the user's to make, and a wrong assumption there is not a detail.

- **Framework and dependency versions** when the choice carries a support, compatibility or upgrade-cost trade-off.
- **Deployment topology and hosting**, including whether an app gets its own domain and whether a container is justified.
- **Data sharing across applications**: who may read another domain's data, and what a new sharing model exposes.
- **Any new schema, any destructive migration, and any change to the authorization model.**
- **Anything that spends money, publishes externally, or sends something as the user.**

Ask with the options, a recommendation and the consequence of each, and continue the work that does not depend on the answer. Do not ask what the tree or an official document already answers, and do not present a decision as settled because it is convenient. When the answer arrives, record it in the decision log or the ADR that already exists, so it is not re-asked next week.
