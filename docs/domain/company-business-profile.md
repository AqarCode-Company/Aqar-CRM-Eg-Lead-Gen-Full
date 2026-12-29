# Company business profile

CRM & Sales owns discovery about a client. The company remains the source of its name,
sector, location and website. The profile records the business model, size, category,
audience, markets, languages, goals, digital presence, integrations, usage, functionality,
growth, budget, timeline and special requirements.

The profile is optional. Existing companies start without one. Industry templates add editable
discovery prompts to the draft only when a user chooses to apply them. They do not confirm
requirements or select a paid plan.

The profile is stored in `crm.companies.business_profile` by migration `0065`. A save
increments its version and rejects a stale version so two editors do not silently overwrite
each other. Reloading replaces the unsaved draft. Budget bounds are nonnegative, ordered,
and require a three-letter currency. Company identity and website are edited on the company.

Commercial recommendations currently use confirmed pains and published services. Mapping
profile requirements to explicit service coverage remains a separate phase. No automatic
recommendation is inferred from an industry template.
