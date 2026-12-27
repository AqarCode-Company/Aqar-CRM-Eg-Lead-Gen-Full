---
name: typescript-engineering
description: Write and review TypeScript in this repository - strictness, boundary typing, type placement, error shapes - against what the compiler is actually configured to enforce today.
---
# TypeScript Engineering

## Purpose and scope

Owns TypeScript as a language and as a compiler configuration: how strict the tree is, how a value that arrives from outside is typed, where a type lives, how an error is shaped, and what a type is allowed to promise. It does not own React rendering (`react-best-practices`), domain meaning (`domain-modeling`), or package boundaries (`workspace-architecture`).

## When to activate

- Writing or changing a type, interface, union, generic, or type guard.
- Touching a `tsconfig*.json`, a path alias, `tsc --noEmit`, or a build that depends on one.
- Typing a boundary: a request body, a query result, a provider payload, an environment variable, a `JSON.parse`, a `catch`.
- Reviewing a diff that adds `as`, `any`, `!`, `@ts-expect-error`, or a duplicated interface.
- Any task where the compiler disagrees with the code and the fastest fix is a cast.

## Current state, and the target

Read this before quoting a rule, and re-read the files rather than trusting this paragraph.

- Two configs, and they see different files. `tsconfig.json` is the client: `target` ES2022, `moduleResolution` bundler, `isolatedModules`, `jsx: react-jsx`, `allowJs: true`, `skipLibCheck: true`, `noEmit`, and it **excludes** `api`. `tsconfig.server.json` extends it, swaps in `types: ["node"]`, includes `api/**/*.ts` and `server.ts`, and excludes tests. `pnpm typecheck` and `pnpm typecheck:server` run them separately, so a type that both sides need has to be visible to both.
- **`strict` is on, and has been since `7591bcc` (PR #235).** The root `tsconfig.json` sets `strict: true` and `tsconfig.server.json` extends it, so both programs check nullability and implicit `any`. What neither sets is `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` or `noImplicitOverride`: an indexed read is typed as its element type even when the index can miss, and an optional property may not be written as `undefined`. A green typecheck is real evidence about nullability and no evidence about those two.
- **The seven apps are stricter than the root.** `packages/typescript-config/base.json` sets `strict` and `noUncheckedIndexedAccess`, and every `apps/*` tsconfig extends it, so code under `apps/` is held to a rule the legacy `src/` is not. Do not assume that a pattern which typechecks in `src/` typechecks in an app.
- **TypeScript in `apps/` and `packages/` is linted with Oxlint** (`pnpm lint:workspace`, `.oxlintrc.json`, D-014): unused names, the rules of hooks, floating promises and awaiting a non-promise. No rule enforces naming or `any`, and the legacy `src/` and `api/` are not linted. ESLint covers `firestore.rules` only.
- The discipline is real anyway, and it is the evidence to imitate: `: any` appears zero times across `api/`, `src/` and `server.ts`, `@ts-expect-error` appears zero times, and `zod` is imported in eight files as the boundary validator.
- **Still ahead:** `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` in the root program, each as its own PR with the error count before and after, and the same strictness in `src/` that `apps/` already has through `packages/typescript-config`.

## Required investigation before you change a type

1. Which config sees this file? Client, server, or both. A type used by `api/_lib` and `src` must live where both can import it, or be mapped explicitly.
2. Who already declares it? Search for the interface name and for its fields before adding one. Three declarations of `AuthUser` exist today: the full one in `api/_lib/assistant.ts` (`uid`, `email`, `emailVerified`) and a narrowed `{ uid: string }` in `api/_lib/assistantEval.ts` and `api/_lib/assistantSkills.ts`. The narrowed copies silently drop `emailVerified`, which is the field the verifier refuses to proceed without.
3. Where does the value come from? A request body, a provider, `JSON.parse`, a query result or an environment variable is `unknown` until a schema or a guard says otherwise.
4. What does the caller do with it? Trace at least one real call site before widening or narrowing a type.
5. What does the compiler say now? Run `pnpm typecheck` and `pnpm typecheck:server` before editing, so the baseline is known and a new error is attributable.

## Engineering principles

- **A type is a claim the compiler can check, not a hope.** If the value can be absent, the type says so and the code handles it. `!` and `as` move the claim from the compiler to you.
- **Parse at the edge, trust inside.** External data is `unknown`; a zod schema or an explicit guard converts it once; everything past that point is typed and not re-validated.
- **One concept, one declaration.** A second interface for the same thing drifts, and the drift is silent because both compile.
- **Narrow, do not cast.** A guard function returning a type predicate keeps the check where the risk is; a cast deletes the check and keeps the risk.
- **Types carry the shape, not the meaning.** A field named `status: string` is not a lifecycle; a union of the actual statuses is (`domain-modeling`).
- **Prefer the compiler to a convention.** If a rule matters, express it as a type or a schema before writing it in a comment.

## Implementation guidelines

**Boundaries.** `unknown` in, schema out, typed everywhere after. Follow the existing `zod` usage rather than inventing a parser. For a `catch`, the error is `unknown`: narrow it (`error instanceof Error`, or a code check) before reading `message`. For an environment variable, read it once at the module edge, throw a named error when it is missing, and never read `process.env.X!` at a call site.

**Errors.** The repository's pattern is `DbError` in `api/_lib/db.ts`: a `status`, a message for the logs, and an optional `code` the screen can translate. A new error path follows it - stable code, human message, no stack or SQL in the response. Do not invent a second error class for the same purpose.

**Placement.** Keep component props beside the component. Keep feature-local types inside `src/features/<feature>/types/`. Keep genuinely cross-feature domain types in `src/types/` (three files today: `competitor.ts`, `crm.ts`, `websitePricing.ts`) and only when more than one feature uses them. Keep API DTOs distinct from entities, form state and filters; map explicitly at the boundary instead of reusing one shape for four jobs. A feature's `index.ts` is its public API; do not create a cross-feature barrel.

**Unions and constants.** Derive a literal union from one `as const` object rather than repeating the string list or reaching for an `enum`.

**Sharing across the client and server.** Because the client config excludes `api`, a shared shape is either moved to a location both include or restated with a mapping and a test. Restating is the weaker option and needs a reason in the PR.

**Strictness changes.** Enable one flag at a time, in its own PR, with the error count before and after in the body. Start with `noImplicitAny` and `strictNullChecks` behaviour at the boundaries; do not flip `strict` in the same change as a feature.

## Anti-patterns

- A second `interface AuthUser` (or any principal, tenant or DTO type) narrowed by hand. It compiles and quietly loses the field the authorization path depends on.
- `as SomeType` on a value that came from outside the process.
- `!` on an optional that can genuinely be missing, to silence a null check.
- `any` in a signature, including `Promise<any>` and `Record<string, any>`. The tree has none; do not be the first.
- `@ts-expect-error` to make a build pass. The tree has none.
- One interface serving as entity, DTO, form state and filter.
- A type-only change bundled with a behaviour change, so a regression cannot be attributed.
- Turning on `strict` and fixing two hundred errors in one unreviewable commit.

## Security considerations

- A type is not an authorization check. Typing `workspaceId: string` proves the field exists, not that it belongs to the caller; the verifier decides (`tenant-boundaries`, `backend-api`).
- A narrowed copy of a principal type can drop `emailVerified` or a role, which is how a security check gets skipped without a diff that looks dangerous. Prefer one declaration and a derived narrowing (`Pick`, `Omit`) over a hand-written copy.
- Do not type a secret as a plain `string` that then flows into a log or a response. Name it (`type SealedKey = string`) and keep it out of serialised shapes.
- `skipLibCheck: true` hides errors inside dependencies, not yours. Do not read a green typecheck as a statement about a third-party type.
- A cast around a payload that will be persisted can store a shape the database will reject at runtime; validate with the schema the handler already has.

## Testing and validation

- `pnpm typecheck` and `pnpm typecheck:server` on the exact commit, both, always. They are different programs.
- A new guard or parser gets a unit test with a valid and an invalid input, including the empty string, `null` and an unexpected extra field.
- A type that crosses client and server gets a test that fails if the two shapes diverge (a compile-time assertion is enough).
- When a type is narrowed to fix a bug, add the case that was previously mis-typed to the existing test suite rather than relying on the compiler alone.
- Report which command ran and what it printed. A typecheck that was not run is not evidence.

## Definition of done

- Both typechecks pass on the exact commit, and the change adds no new `any`, `!`, `@ts-expect-error` or hand-written duplicate interface.
- Every external value touched by the change is parsed at the edge, not cast.
- Types live where the owning feature or the shared area puts them, and the public surface of the feature did not widen without a reason.
- If strictness changed, the flag, the error count before and after, and the remaining work are in the PR body.
- What remains unverified is stated, not implied.

## Related skills

`domain-modeling` for what a type means, `react-best-practices` for component typing, `workspace-architecture` for where shared types live, `backend-api` for boundary handlers, `testing-quality` for the commands.
