---
name: arabic-ux-content
description: Write or review Aqar CRM UI copy, Arabic RTL/English LTR localization, or real-estate social content.
---
# Arabic UX and Content
Arabic RTL is the default and English LTR is supported. Reuse translation keys and vocabulary. Keep labels specific and concise; make success/errors explain what happened and the next action. Check mixed-direction text, names, numbers, dates, currencies, punctuation, tables, forms, icons and responsive layout. Use existing i18n and locale formatting; never hard-code translated UI strings. For real-estate content separate verified facts from suggestions; never invent price, availability, legal status, return, location or market data. Preserve human approval and platform rules for publishing.

## Locale, direction and shared strings across applications

- Direction and language belong to the document: each app sets `lang` and `dir` on the root element per locale, and the layout is correct in both. A shared component reads direction from the document or a context, never from a hard-coded `dir="rtl"`.
- Translation keys live in `packages/i18n` once it exists. No app keeps a private copy of a shared key, and no shared component hard-codes a string in either language. Adding a key means adding it in both languages in the same change.
- Metadata is copy: page titles, descriptions and Open Graph text are localized per route, not inherited from one English title.
- Numbers, dates, currency and percentages go through `Intl` with the active locale. A date formatted once in the server render and again in the browser must not disagree, or hydration will show it.
- In the target apps, locale is part of the URL or the routing segment. Preserve existing public URLs when a surface moves; a legal page that changes address breaks links the user already published.
