---
name: grilling
description: Surface unresolved product or architecture decisions with focused questions, a recommended default and the consequence of each option.
---
# Grilling

## Purpose and scope

Owns the question an agent may ask: which gaps belong to the user rather than to the repository, how the question is framed, and what happens to the answer afterwards. It does not own the facts (`research`), the record once the answer exists (`decision-records`), or the plan the answer unblocks (`wayfinder`).

## When to activate

- The work has reached a gap that code, documents and history do not settle.
- A choice would materially affect behavior, domain ownership, privacy, permissions, retention, or acceptance criteria.
- A previous answer is being re-litigated because nobody recorded it.
- A reviewer or another agent asks a question that is really a decision.

Not for: a routine request with a clear outcome, or a fact you have not yet looked for.

## Required investigation

1. Read the code and the documents that could answer it before framing a question. Most gaps are filled from the repository.
2. Search `docs/decisions/decision-log.md` for an entry that already settles it, and `docs/agents/issue-tracker.md` for an open issue that asks it.
3. Check whether the question is a fact (findable) or a decision (the user's). A fact dressed as a question spends the user's attention on work you could have done.
4. Find what the answer unblocks and what can proceed without it, so the question carries no more than it must.

## Engineering principles

- **Investigate facts yourself.** Reading, searching and running the command are yours; choosing is not.
- **Ask only about decisions that materially affect behavior, domain ownership, privacy, permissions, retention, or acceptance criteria.** A question about a detail you can decide makes the next question harder to notice.
- **Read code and documents first, then present only blocking questions**, a recommended answer, and the consequence of each option.
- **Continue independent work.** A blocked decision blocks the part that depends on it, not the task.
- **Do not turn a clear routine request into an interview.** One question at a time, and only when the answer changes what you do.
- **Never silently decide security or business policy.** That is the failure this skill exists to prevent.

## Implementation guidelines

**Decisions that belong to the user.** Most gaps are filled from the repository. A few are the user's to make, and a wrong assumption there is not a detail.

- **Framework and dependency versions** when the choice carries a support, compatibility or upgrade-cost trade-off.
- **Deployment topology and hosting**, including whether an app gets its own domain and whether a container is justified.
- **Data sharing across applications**: who may read another domain's data, and what a new sharing model exposes.
- **Any new schema, any destructive migration, and any change to the authorization model.**
- **Anything that spends money, publishes externally, or sends something as the user.**

**How to ask.** Ask with the options, a recommendation and the consequence of each, and continue the work that does not depend on the answer. State the default you would take if nobody answers, and what it costs to change later. One message, one decision: a list of five questions gets answered in order of convenience rather than importance.

**What not to ask.** Do not ask what the tree or an official document already answers, and do not present a decision as settled because it is convenient.

**What happens to the answer.** When it arrives, record it in the decision log or the ADR that already exists, so it is not re-asked next week. `docs/decisions/decision-log.md` is the one authoritative log; the entry carries the ID, the status, the date and what it supersedes (`decision-records`).

## Anti-patterns

- An interview where a search would have answered three of the five questions.
- A decision presented as a finding: "I used X" when X was the user's call.
- A recommendation with no consequence attached, so the user cannot weigh it.
- A question that hides the cost, the risk or the alternative.
- Re-asking a question the decision log already answers.
- Blocking the whole task on a decision that affects one screen.
- Deciding a privacy, retention or authorization policy because asking felt slow.

## Security considerations

- Privacy, permissions, retention and authorization are on the list for a reason: an agent that assumes an answer here creates a policy nobody approved. Ask, and name what the assumption would expose.
- A question about access or data sharing includes the audience and the blast radius, not only the mechanism.
- Never put a secret, a customer record or a credential in a question to make it concrete. Describe the shape of the data, not the data.
- An answer given in passing is not an approval for a wider action. Record what was decided and its scope.

## Testing and validation

- Before asking, name the fact you searched for and where you searched. If you cannot name it, you have not looked.
- After the answer, check that the record exists in `docs/decisions/decision-log.md` and that the dependent work cites it.
- Confirm the question was blocking: if the task could have continued without the answer, it should have continued.
- Report what you decided yourself and on what evidence, so the user can see the line between the two.

## Definition of done

- The question is one decision, with options, a recommendation, the consequence of each and the default you would take.
- The facts around it were searched first and the search is named.
- Independent work continued, and the blocked part is named.
- The answer is recorded in the existing decision log with its ID and date.
- Nothing about privacy, permission, retention, money or publishing was decided on the user's behalf.

## Related skills

`research` for the facts around the question, `decision-records` for the record, `wayfinder` for the plan the answer unblocks, `issue-delivery` when the answer belongs on an issue.
