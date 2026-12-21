---
name: web-design-guidelines
description: Review user interface code for accessibility, usability, forms, responsive behavior, and bilingual locale issues.
---
# Web Design Guidelines
Review requested files and surrounding components. Report concrete issue, location, user impact and correction. Check semantic structure, keyboard access/focus, labels/validation, error/empty states, contrast, touch targets, reduced motion, image alternatives, responsive behavior and locale formatting. Check RTL and LTR separately, including mixed text, numbers, dates, currency and icons. Preserve translation keys and design tokens. Do not present style preference as an accessibility defect.

## Rendered output, metadata and navigation

A review of a client-rendered SPA inspects components; a review of a server-rendered app inspects what the server actually returns. Check the served HTML for a page, not only the React tree:

- Heading order and landmark structure in the initial HTML, before hydration adds anything.
- `title`, meta description, canonical URL and Open Graph tags per route and per locale. In the target apps this is `generateMetadata`, and a route that renders fine but ships an empty title is a defect.
- Focus after client-side navigation: a route change moves focus and announces the new page, and a streamed section that arrives late is announced through `aria-live` rather than silently appearing.
- The skip link, the current-page state in navigation, and back/forward behaviour that restores scroll and form state.
- Signs of a hydration mismatch: content that flashes, resets, or differs between the served HTML and the first client render. A mismatch is a correctness bug even when it looks harmless.
- Loading, error and empty states reachable by keyboard and readable by a screen reader, including the error boundary's fallback.

Check RTL and LTR on the served page for each app: direction, mirrored icons and numerals are decided by the document, not only by a component.
