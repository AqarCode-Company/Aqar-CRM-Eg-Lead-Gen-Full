---
name: arabic-ux-content
description: Write or review Aqar CRM UI copy, Arabic RTL/English LTR localization, or real-estate social content, against how direction, fonts and strings are actually implemented here.
---
# Arabic UX and Content

## Purpose and scope

Owns the words and the direction: UI copy in both languages, RTL and LTR behaviour, locale formatting, and the content the product publishes. It does not own the visual system (`frontend-design`), accessibility review (`web-design-guidelines`), or the publishing mechanics (`backend-api`, `devops-vercel`).

## When to activate

- Writing or changing any user-visible string, label, message, empty state or error.
- Adding a key to `src/i18n/ar.json` or `en.json`.
- Anything that renders in both directions: tables, forms, mixed text, icons, charts.
- Authoring content the product publishes: social posts, campaign copy, WhatsApp templates, chatbot replies.
- Reviewing a screen for RTL breakage.

## Current state

Read the tree; these are the facts the rules rest on.

- **Arabic is the default document.** `index.html` is `<html lang="ar" dir="rtl">`; English is the supported alternative. The shell, not a component, decides direction.
- **Strings live in two files.** `src/i18n/ar.json` and `src/i18n/en.json`, consumed through `src/i18n/I18nContext.tsx`. A key exists in both or it does not exist.
- **Fonts are self-hosted and preloaded.** The woff2 faces are served from `/fonts/`, and the two a first paint needs are preloaded from `index.html`. `src/lib/performance.guard.test.ts` asserts the Arabic semibold face used by the shared page title is preloaded - a typography change that drops it fails the unit suite.
- **The visual layer is tokens and primitives.** `src/styles/tokens.css` holds every literal value, `src/styles/primitives.css` builds layout from those names, and `scripts/check-style-layer.mjs` fails a screen that writes its own styling. Direction-sensitive values belong in the tokens, not in a component.
- **Content surfaces that exist:** CRM field labels and empty states, campaign and social copy through the social publishing path, WhatsApp templates, chatbot replies, and the generated legal pages, whose support address and site URL come from `src/legal/legalConfig.ts`.

## Target state (after #203)

Target-only. Each line becomes current when the tree shows it, and none of it is true today.

- Translation keys live in `packages/i18n` once it exists. No app keeps a private copy of a shared key, and no shared component hard-codes a string in either language. Adding a key means adding it in both languages in the same change.
- In the target apps, locale is part of the URL or the routing segment. Preserve existing public URLs when a surface moves; a legal page that changes address breaks links the user already published.

## Required investigation

1. Which surface is this string on: an internal CRM label, a published post, a legal page, or a system message?
2. Does the key already exist in both JSON files? Search before adding; a near-duplicate key is how two translations of one word appear.
3. How does the surrounding layout behave in RTL? Check the container, the table and the icon before writing copy that assumes a side.
4. What is verified fact and what is a suggestion? For property or market content, the boundary is the whole rule.
5. Who approves publication, and on which platform? The approval step is part of the feature, not an afterthought.

## Engineering principles

- **Direction belongs to the document.** Each app sets `lang` and `dir` on the root element per locale, and the layout is correct in both. A shared component reads direction from the document or a context, never from a hard-coded `dir="rtl"`.
- **Reuse translation keys and vocabulary.** A second key for the same concept is a second translation waiting to disagree.
- **Labels are specific and short.** A button says what it does; a field label says what to enter.
- **Errors explain what happened and the next action.** Not an apology, not a code.
- **Never hard-code a translated UI string.** Use the existing i18n path; a literal in a component is invisible to the other language.
- **Numbers, dates and money are locale data.** They go through `Intl` with the active locale, not string concatenation.
- **Facts and suggestions are different content.** Never invent price, availability, legal status, return, location or market data.
- **Approval is a rule, not a courtesy.** Preserve human approval and platform rules for publishing.

## Implementation guidelines

**Adding a string.** Add the key to `ar.json` and `en.json` in the same change. Write the Arabic first and translate into English, because Arabic is the default reading direction and the layout is designed for it. Keep the key name in the domain vocabulary, not in the English sentence.

**Writing Arabic copy.** Short sentences, concrete verbs, no transliterated English where an Arabic term exists in the product's own vocabulary. Use the product's established terms for pipeline, company, opportunity and stage rather than inventing synonyms.

**Mixed direction.** Check names, numbers, dates, currencies, punctuation, tables, forms, icons and responsive layout with Latin and Arabic content in the same line. A number at the start of an Arabic sentence, a parenthesised English name and a date range are the three places it breaks. Use directional isolates where the platform supports them rather than reordering characters.

**Numbers and dates.** `Intl.NumberFormat` and `Intl.DateTimeFormat` with the active locale; currency with its own symbol and decimals. A date rendered once on the server and again in the browser must agree.

**Metadata and legal pages.** Metadata is copy: titles, descriptions and Open Graph text are localized per route, not inherited from one English title. The legal pages are generated with the support address from `legalConfig`; changing the address is a content change with a rebuild.

**Published content.** Separate verified facts from suggestions, name the source of a fact, and leave the approval step intact. Platform rules for the destination apply before the product's preferences.

## Anti-patterns

- A string literal in a component, in either language.
- A key added to `en.json` only.
- `dir="rtl"` hard-coded in a shared component.
- An icon that points the wrong way in RTL, or a "next" chevron that is not mirrored.
- Concatenating a number and a currency symbol instead of formatting.
- Inventing a price, a return, an availability or a legal status to make copy read better.
- Publishing without the approval step, or treating a draft as approved.
- A second translation key for a word the product already has.

## Security considerations

- Publishing as the workspace is an external action: the copy carries the workspace's name. Never publish, or prepare for publish, without the approval the product requires.
- Never include a customer name, a phone number, an email or a private deal detail in content that leaves the product.
- The legal pages are generated from configuration; a secret placed in `legalConfig.ts` would ship to a public page.
- A right-to-left rendering bug can hide or reorder a security-relevant value (an amount, a status, a permission). Treat a mixed-direction defect on those fields as a correctness bug, not a polish item.

## Testing and validation

- Both directions on a real render: Arabic first, then English, on a narrow and a wide screen.
- The unit suite, because `performance.guard.test.ts` holds the Arabic font preload; a typography change that drops it fails there.
- `pnpm check:style` when a layout or token changed, and `pnpm audit:a11y` for the browser pass on the covered routes.
- A string change: search both JSON files for the old key and confirm nothing references it before removing it.
- Report what was checked in each direction and what was not.

## Definition of done

- Every new string exists in both language files, and no literal was introduced in a component.
- The screen was reviewed in Arabic RTL and English LTR, including a narrow layout and any mixed-direction line.
- Numbers, dates and currency are formatted through `Intl`, not concatenated.
- Published content separates verified fact from suggestion, and the approval step is intact.
- The guard suite and the style check still pass, and what was not verified is stated.

## Related skills

`frontend-design` for the visual direction, `web-design-guidelines` for the accessibility review, `performance-and-seo` for metadata and the font preload, `frontend-product-flow-architect` for where the copy lives.
