# Research to solution data flow

Market Research owns `crm.research_findings` and their evidence links. Solution Studio owns
`crm.solution_briefs`. Migration 0081 introduces `crm.research_brief_links` as the canonical
many-to-many relationship. Composite foreign keys require both records to belong to the same
workspace. Removing a link preserves both records.

The research project screen links an existing brief or creates a new draft brief and its link in
one transaction. The title is prefilled from the finding and can be edited. The solution screen
reads the same links and opens the originating research project. The finding remains the source
of truth for its text and evidence.

The signed-in `research-brief-links` action derives the workspace from the session. Writes use
the workspace guard and record changes in the audit log. PostgreSQL integration tests exercise
both read directions, duplicate links, cross-workspace rejection, creation and unlinking.
The existing solution-to-proposal and blueprint-to-delivery handoffs remain separate operations.
