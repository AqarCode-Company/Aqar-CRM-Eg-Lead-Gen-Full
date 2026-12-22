---
name: arabic-ux-content
description: Write or review Aqar CRM UI copy, Arabic RTL/English LTR localization, or real-estate social content, against how direction, fonts and strings are actually implemented here.
---
# Arabic UX and Content

## Purpose and scope

Owns the words and the direction: UI copy in both languages, RTL and LTR behaviour, locale formatting, and the content the product publishes. It does not own the visual system (`frontend-design`), accessibility review (`web-design-guidelines`), or the publishing mechanics (`backend-api`, `devops-vercel`).

## When to activate

- Writing or changing any user-visible string, label, message, empty state or error.
- Adding a key to `packages/i18n/src/ar.json` or `en.json`.
- Anything that renders in both directions: tables, forms, mixed text, icons, charts.
- Authoring content the product publishes: social posts, campaign copy, WhatsApp templates, chatbot replies.
- Reviewing a screen for RTL breakage.

## Current state

Read the tree; these are the facts the rules rest on.

- **Arabic is the default document.** `index.html` is `<html lang="ar" dir="rtl">`; English is the supported alternative. The shell, not a component, decides direction.
- **Strings live in two files.** `packages/i18n/src/ar.json` and `packages/i18n/src/en.json`, consumed through `src/i18n/I18nContext.tsx`. A key exists in both or it does not exist, and the two files hold the same 1582 flattened keys as this was written. The package is shared, so no app keeps a private copy of a shared key and no shared component hard-codes a string in either language. The command below is how you check parity instead of trusting it.
- **Fonts are self-hosted and preloaded.** The woff2 faces are served from `/fonts/`, and the two a first paint needs are preloaded from `index.html`. `src/lib/performance.guard.test.ts` asserts the Arabic semibold face used by the shared page title is preloaded - a typography change that drops it fails the unit suite.
- **The visual layer is tokens and primitives.** `packages/design-tokens/tokens.css` holds every literal value, `packages/ui/src/styles/primitives.css` builds layout from those names, and `scripts/check-style-layer.mjs` fails a screen that writes its own styling. Direction-sensitive values belong in the tokens, not in a component.
- **Content surfaces that exist:** CRM field labels and empty states, campaign and social copy through the social publishing path, WhatsApp templates, chatbot replies, and the generated legal pages, whose support address and site URL come from `packages/ui/src/legal/legalConfig.ts`.

## Target state (after #203)

Target-only. Each line becomes current when the tree shows it, and none of it is true today.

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

**Adding a string.** Add the key to `packages/i18n/src/ar.json` and `packages/i18n/src/en.json` in the same change. Write the Arabic first and translate into English, because Arabic is the default reading direction and the layout is designed for it. Keep the key name in the domain vocabulary, not in the English sentence.

**Key parity, as a command.** The two files are nested objects, so compare the flattened paths and fail on any difference in either direction:

```bash
node -e '
const fs = require("fs");
const flat = (o, p = "") => Object.entries(o).flatMap(([k, v]) => v && typeof v === "object" ? flat(v, p + k + ".") : [p + k]);
const read = (f) => new Set(flat(JSON.parse(fs.readFileSync(f, "utf8"))));
const ar = read("packages/i18n/src/ar.json");
const en = read("packages/i18n/src/en.json");
const missingInAr = [...en].filter((k) => !ar.has(k));
const missingInEn = [...ar].filter((k) => !en.has(k));
console.log(`ar ${ar.size} keys, en ${en.size} keys`);
console.log("missing in ar:", missingInAr);
console.log("missing in en:", missingInEn);
process.exit(missingInAr.length || missingInEn.length ? 1 : 0);
'
```

It prints the two counts and both lists, and exits 1 when either list is non-empty. An empty key value passes this check and is still a defect: search the two files for `""` after a rename, because a key that exists in both languages and says nothing is worse than a missing one.

**Writing Arabic copy.** Short sentences, concrete verbs, no transliterated English where an Arabic term exists in the product's own vocabulary. Use the product's established terms for pipeline, company, opportunity and stage rather than inventing synonyms.

**Mixed direction.** Check names, numbers, dates, currencies, punctuation, tables, forms, icons and responsive layout with Latin and Arabic content in the same line. A number at the start of an Arabic sentence, a parenthesised English name and a date range are the three places it breaks. Use directional isolates where the platform supports them rather than reordering characters.

**Numbers and dates, worked.** `Intl.NumberFormat` and `Intl.DateTimeFormat` with the active locale, never string concatenation. The two locales are not the same format with a different word, and one example shows all three traps:

```ts
const amount = 1250000;
new Intl.NumberFormat('ar-EG', { style: 'currency', currency: 'EGP', maximumFractionDigits: 0 }).format(amount);
// ١٬٢٥٠٬٠٠٠ ج.م.   - Arabic-Indic digits, the symbol after the number, directional marks at both ends
new Intl.NumberFormat('en-EG', { style: 'currency', currency: 'EGP', maximumFractionDigits: 0 }).format(amount);
// EGP 1,250,000     - Latin digits, the code before the number
new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date('2026-12-22T00:00:00Z'));
// ٢٢ ديسمبر ٢٠٢٦
new Intl.DateTimeFormat('en-EG', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date('2026-12-22T00:00:00Z'));
// December 22, 2026
```

Three consequences for the code around it. The digit system changes, so anything that parses the rendered string back to a number must normalise Arabic-Indic digits (`\u0660`-`\u0669`) first. The Arabic output carries direction marks, so it is not safe to compare, trim or truncate it as plain text. And the symbol position changes, so a layout that reserves a fixed leading or trailing column for a currency breaks in one of the two languages. A date rendered once on the server and again in the browser must agree: pass the same locale and the same time zone explicitly rather than letting each runtime pick a default.

**Font and weight pairs.** One superfamily, one ramp, two scripts. The values are in `packages/design-tokens/tokens.css` and nowhere else.

| Role | Token | Faces | Weights |
|---|---|---|---|
| Arabic UI text | `--font-arabic` | `IBM Plex Sans Arabic`, then `IBM Plex Sans`, then the metric-adjusted fallbacks | 400, 500, 600, 700 as four static files |
| English UI text | `--font-latin` | `IBM Plex Sans`, then `IBM Plex Sans Arabic` | one variable file per subset, 100-700 |
| Code, figures in a table | `--font-code` | `IBM Plex Mono`, then `IBM Plex Sans Arabic` | the three static weights the app uses |

The rules that follow from that table:

- **Use `--font-weight-normal`, `-medium`, `-semibold` or `-bold` only.** Both families carry all four, so a level keeps its weight when the language changes. A weight outside the ramp (450, 800) matches no face and the browser synthesises one, which renders differently in each script.
- **Arabic text is one step larger and looser.** `html[lang='en']` steps every `--text-*` token down by one pixel and tightens the leading (1.35-1.45 against 1.55-1.7), because Plex Arabic carries marks above and descenders below. Do not pin a size or a line-height in a component to make one language look right; that is the value the tokens exist to hold.
- **A new face or weight is a token change plus a preload decision.** It means a new `@font-face` in the token file, a subset in `/fonts/`, and a line in `index.html` if the first paint needs it. `src/lib/performance.guard.test.ts` asserts the Arabic semibold preload the shared page title uses, so dropping it fails the unit suite.
- **Never add a third family to cover a missing glyph.** A fallback chain that reaches the system font is how the two scripts end up with different rhythm at the same size; the fallbacks in the token file are already metric-adjusted for that reason.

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
