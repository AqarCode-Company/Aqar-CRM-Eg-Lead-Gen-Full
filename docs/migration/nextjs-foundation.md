# Next.js Foundation (Issue #203)

- **Purpose:** Record the version decision and the first implemented slice of the Next.js App Router foundation and shared packages.
- **Source baseline:** `main` @ `2c77acb` plus the pnpm migration branch (`opencode/202-pnpm-workspaces`, PR #208). Branch: `opencode/203-nextjs-foundation`.
- **Status:** Foundation slice implemented. The full seven-application migration is not.

## 1. Version decision

| Package | Version | Why |
|---|---|---|
| Next.js | `16.5.3` | Current stable; requires Node `>=20.9.0` and accepts React `^19` |
| React / React DOM | `19.3.1` | Already the repository's installed React 19 |
| TypeScript | `^7.0.2` (resolved 7.1.2) | Already the repository's compiler |
| Tailwind CSS | `^4.3.3` | The design tokens contain a Tailwind v4 `@theme` block |
| Node | `>=20` at the root; Next needs `>=20.9.0` | CI runs Node 22 |

`next.config.ts` is typed with `NextConfig`. The App Router uses Server Components by default; `cookies()` is the only dynamic read in the shell, so a locale cookie decides `lang`/`dir`.

## 2. Implemented structure

```
apps/crm-sales/            @aqar/crm-sales - Next.js App Router shell (application 05)
  app/layout.tsx           RTL/LTR from the locale cookie, metadata, design tokens
  app/page.tsx             Server Component foundation page
  app/globals.css          Tailwind v4 + @aqar/design-tokens
  postcss.config.mjs
packages/design-tokens/    @aqar/design-tokens - the canonical tokens (moved from src/styles)
packages/typescript-config/ @aqar/typescript-config - base / nextjs / library configs
scripts/check-package-boundaries.mjs
tests/package-boundaries.test.ts
```

The legacy Vite app stays deployable: `src/index.css` imports `@aqar/design-tokens/tokens.css`, and the style-layer guard now reads the token file from its package location.

## 3. Boundary rules (enforced)

`pnpm run check:boundaries` fails when:

- an application imports another application;
- a package imports an application;
- a workspace package is imported without being declared in the importer's `package.json`;
- an import uses a subpath the target does not export;
- a relative import escapes into another workspace package or app.

Four fixture tests pin the guard.

## 4. What this slice does not do

- It does not migrate any CRM route or component; the legacy app remains the product.
- It does not create `packages/ui`, `auth`, `tenant-context`, `api-client`, `contracts`, `permissions`, `i18n`, `telemetry`, `testing` or `eslint-config`. Packages are created when their owning slice needs them, not to fill the tree.
- It does not scaffold the other six applications.
- It does not implement auth/tenant tests: Firebase authentication stays in the legacy app until the auth package slice.

## 5. Next slices

1. `packages/ui`: move shared primitives after an import-graph inventory.
2. `packages/auth` + `packages/tenant-context`: Firebase client and workspace context.
3. `packages/api-client` + `packages/contracts`: the authenticated client and the API contract.
4. `packages/i18n`: the ar/en dictionaries.
5. Extract the remaining applications one route group at a time with parity.

## 6. Verification

- `pnpm --filter @aqar/crm-sales build`: production build passes.
- `pnpm run check:boundaries`: clean.
- `pnpm exec vitest run tests/package-boundaries.test.ts`: 4 passed.
- `pnpm run check:style`, `pnpm run check:docs`, `pnpm run typecheck`: pass.
