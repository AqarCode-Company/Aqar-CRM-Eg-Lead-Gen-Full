# UI skill routing

The [UI Skills frontend catalog](https://www.ui-skills.com/skills/frontend) is a source of guidance, not a second design system. This is a project routing matrix. CORE means load for a whole-product system task. ON-DEMAND means load only for the named task. OPTIONAL means use the existing project skill when helpful. REJECTED means do not install a separate overlapping or unsuitable skill. The four installed files are original project adaptations, not upstream distributions. For animation-performance the linked 60fps skill is a related alternative, not an exact-name match.

| Candidate | Decision | Reason | Project route | Catalog source |
|---|---|---|---|---|
| design-system-boss | CORE | Project adaptation | design-system-boss | [source](https://www.ui-skills.com/skills/arla6ka/design-system-boss) |
| frontend-design-deslop | ON-DEMAND | Refine generic or repetitive screens within existing Aqar tokens and components | frontend-design-deslop | [source](https://github.com/samber/cc-skills/blob/main/skills/frontend-design-deslop/SKILL.md) |
| design-system | REJECTED | Tokens already owned by design-tokens and frontend-design | frontend-design | [source](https://www.ui-skills.com/skills/nextlevelbuilder/design-system) |
| frontend-ui-engineering | REJECTED | Component guidance already covered | frontend-design + react-best-practices | [source](https://www.ui-skills.com/skills/addyosmani/frontend-ui-engineering) |
| design-system-evolution | ON-DEMAND | Project adaptation | design-system-evolution | [source](https://www.ui-skills.com/skills/kemiljk/design-system-evolution) |
| migrate-design-system | REJECTED | Full migration is outside the existing shared system | design-system-evolution | [source](https://www.ui-skills.com/skills/arla6ka/migrate-design-system) |
| taste-skill | OPTIONAL | Visual inspiration only with an explicit design task | ui-ux-pro-max + impeccable | [source](https://www.ui-skills.com/skills/leonxlnx/taste-skill) |
| better-layout | OPTIONAL | Layout critique covered by existing project guidance | frontend-design + impeccable | [source](https://www.ui-skills.com/skills/jakubkrehel/better-layout) |
| dashboard-design | ON-DEMAND | Project adaptation | dashboard-design | [source](https://www.ui-skills.com/skills/abdiraimov-otabek/dashboard-design) |
| design-for-repetition | ON-DEMAND | Project adaptation | design-for-repetition | [source](https://www.ui-skills.com/skills/kemiljk/design-for-repetition) |
| better-writing | REJECTED | Bilingual content ownership already exists | arabic-ux-content | [source](https://www.ui-skills.com/skills/jakubkrehel/better-writing) |
| semantic-html-first | REJECTED | Semantic and keyboard guidance already exists | web-design-guidelines | [source](https://www.ui-skills.com/skills/kemiljk/semantic-html-first) |
| micro-interaction | OPTIONAL | Use existing motion primitives and reduced-motion rules | frontend-design + web-design-guidelines | [source](https://www.ui-skills.com/skills/iart-ai/micro-interaction) |
| component-docs | ON-DEMAND | Use existing documentation and shared component contracts | documentation-standards + design-system-evolution | [source](https://www.ui-skills.com/skills/arla6ka/component-docs) |
| responsive-design | REJECTED | Responsive implementation is covered by project UI rules | frontend-design + web-design-guidelines | [source](https://www.ui-skills.com/skills/wshobson/responsive-design) |
| prefer-container-queries | OPTIONAL | Use only when the component depends on its container width | frontend-design + design-system-evolution | [source](https://www.ui-skills.com/skills/flornkm/prefer-container-queries) |
| adapt | OPTIONAL | Use for a requested device-specific refinement | frontend-design + impeccable | [source](https://www.ui-skills.com/skills/pbakaus/adapt) |
| unprompted-mobile | OPTIONAL | Web mobile review already has project checks | web-design-guidelines | [source](https://www.ui-skills.com/skills/mocasus/unprompted-mobile) |
| mobile-native | OPTIONAL | Only for evidenced mobile web interaction issues | web-design-guidelines | [source](https://www.ui-skills.com/skills/emilkowalski/mobile-native) |
| accessibility-engineering | ON-DEMAND | Use the project accessibility review contract | web-design-guidelines + testing-quality | [source](https://www.ui-skills.com/skills/addyosmani/accessibility-engineering) |
| accessibility | REJECTED | Overlaps accessibility engineering and existing rules | web-design-guidelines | [source](https://www.ui-skills.com/skills/addyosmani/accessibility) |
| audit-and-fix | REJECTED | Use existing review and verified fixes | web-design-guidelines + impeccable | [source](https://www.ui-skills.com/skills/accesslint/audit-and-fix) |
| accessible-animation | ON-DEMAND | Check reduced motion in shared motion utilities | web-design-guidelines + react-best-practices | [source](https://www.ui-skills.com/skills/iart-ai/accessible-animation) |
| modern-web-guidance | OPTIONAL | Check relevant browser support for the change | web-design-guidelines | [source](https://www.ui-skills.com/skills/vercel-labs/modern-web-guidance) |
| core-web-vitals | ON-DEMAND | Measure actual page experience before optimizing | performance-and-seo | [source](https://www.ui-skills.com/skills/addyosmani/core-web-vitals) |
| performance | REJECTED | Existing performance skill owns browser budgets | performance-and-seo | [source](https://www.ui-skills.com/skills/addyosmani/performance) |
| react-component-performance | ON-DEMAND | Profile rendering before changing components | react-best-practices + performance-and-seo | [source](https://www.ui-skills.com/skills/dimillian/react-component-performance) |
| animation-performance | OPTIONAL | Use motion measurement guidance when animation is involved | react-best-practices + performance-and-seo | [source](https://www.ui-skills.com/skills/iart-ai/60fps-animation) |
| diagnosing-bugs | ON-DEMAND | Reproduce and test the observed issue | testing-quality + interaction-audit | [source](https://www.ui-skills.com/skills/mattpocock/diagnosing-bugs) |
| agent-browser | ON-DEMAND | Use the existing browser and E2E workflow | testing-quality | [source](https://www.ui-skills.com/skills/vercel-labs/agent-browser) |
| screenshot | ON-DEMAND | Capture rendered evidence using the existing test harness | testing-quality + impeccable | [source](https://www.ui-skills.com/skills/danny/screenshot) |
| ui-review | ON-DEMAND | Review one rendered screen at a time | impeccable + interaction-audit | [source](https://www.ui-skills.com/skills/arla6ka/ui-review) |
| audit-ai-design-slop | OPTIONAL | Use critique for generic or unsupported visual patterns | impeccable | [source](https://www.ui-skills.com/skills/mengto/audit-ai-design-slop) |
| replica | REJECTED | No visual replica workflow needed for normal product work | frontend-design | [source](https://www.ui-skills.com/skills/albertirgi/replica) |
| tdd | ON-DEMAND | Use existing behavior-focused tests | testing-quality | [source](https://www.ui-skills.com/skills/mattpocock/tdd) |

## Invocation order

1. Read AGENTS.md and the feature owner. For a whole-system request start with design-system-boss. For a screen start with frontend-design or frontend-product-flow-architect.
2. Load design-system-evolution only for a shared API decision, dashboard-design for metric surfaces, or design-for-repetition for recurring work. Use web-design-guidelines and arabic-ux-content for relevant accessibility and bilingual checks.
3. Use react-best-practices or nextjs-app-router for implementation, performance-and-seo for measured page costs, and testing-quality for checks. Use impeccable for a requested critique. Do not load the whole catalog.

## Repository evidence

- Seven Next.js apps live under apps/. Route examples include crm-sales/app/(app)/companies, market-research/app, solution-studio/app, commercial-hub/app/(app)/proposals, delivery-success/app, growth-operations/app and venture-studio/app. Inspect the owning route and feature before changing it.
- packages/design-tokens/tokens.css owns named values. packages/ui/src/Layout.tsx provides Grid, Stack, Row and Panel. packages/ui/package.json names public exports. The shared shell owns navigation and locale direction.
- Existing frontend-design and web-design-guidelines cover tokens, logical layout, focus and states. scripts/check-style-layer.mjs and the rendered spacing audit have different coverage. Inspect the actual guard scope before concluding a screen is covered.
- .claude/agents contains reviewers and .codex/hooks.json contains local hooks. No new agents, hooks, dependencies or global configuration are needed for these routes.

## Prioritized follow-up

1. For the next shared layout change, sample Grid consumers across all seven apps at narrow and wide widths. Check dense tables, overflow and logical spacing in both directions. Record screenshots and exact routes before altering tokens.
2. For the next dashboard task, verify metric definitions and filter behavior with metric-reconciliation, then inspect chart labels and empty states in both themes.
3. For repeated CRM and delivery tasks, trace the entire interaction with interaction-audit and check retained context and keyboard focus after errors.
4. For performance work, collect comparable browser measurements before changing rendering. No runtime performance or visual pass is claimed by this source inventory.

## Verification

Regenerate the skill index with node scripts/generate-skills-index.mjs, then run it with --check and run node scripts/check-docs.mjs. UI changes also require the relevant component tests, pnpm check:style and browser checks of affected screens in Arabic and English, light and dark. Record unavailable checks explicitly.

### Initial shared layout correction

`GridColumns` includes 1, while the shared stylesheet previously defined only grids 2–6. The single-column class therefore lacked grid layout, compact density and dividers. `packages/ui/src/styles/primitives.css` now includes it in the shared rules, with a component and stylesheet contract test in `packages/ui/src/Layout.test.tsx`. No screen was redesigned. The targeted layout, style-token and page-anatomy tests passed, as did the style, documentation and generated-index checks. A rendered browser comparison remains unverified.
