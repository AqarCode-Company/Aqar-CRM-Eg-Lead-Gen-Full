# Security patch for issue #18

Apply these three surgical edits to `api/_lib/db.ts` on main.

## 1. Header comment (near top of file)

Replace:

```
 * Every request must carry a Firebase Auth ID token. The token is verified with
 * Google on each call (cached for a few minutes), and every statement is scoped
 * to that user's workspace, so one user can never read or write another's rows.
```

With:

```
 * Every request must carry a Firebase Auth ID token. The token is verified with
 * Google on each call (cached for a few minutes). Verified email is required
 * (fail-closed). Every statement is scoped to that user's workspace, so one
 * user can never read or write another's rows.
```

## 2. authenticate() — enforce verified email

Replace:

```ts
async function authenticate(
  headers: Record<string, string | string[] | undefined>,
): Promise<DbApiResult | AuthUser> {
  return authenticateRequest(headers);
}
```

With:

```ts
async function authenticate(
  headers: Record<string, string | string[] | undefined>,
): Promise<DbApiResult | AuthUser> {
  // Security model (security_spec.md + issue #18): workspace access requires a
  // verified email. Fail closed when verification cannot be established.
  return authenticateRequest(headers, { requireVerifiedEmail: true });
}
```

## 3. handleDbAction catch — sanitize 500 responses

Replace the generic catch body:

```ts
    const message = err instanceof Error ? err.message : String(err);
    console.error('db api error', action, message);
    return { status: 500, body: { error: message } };
```

With:

```ts
    // Log internal detail server-side only; never return raw provider/DB messages.
    const message = err instanceof Error ? err.message : String(err);
    console.error('db api error', action, message);
    return { status: 500, body: { error: 'An unexpected error occurred. Please try again later.' } };
```

## Why

- `security_spec.md` requires `email_verified == true` for workspace access.
- Email + Sheets handlers already enforce this; the main DB API did not.
- 500 responses previously leaked raw `err.message` (provider/DB internals).
