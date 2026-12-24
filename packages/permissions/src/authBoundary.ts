/**
 * The identity boundary's answers, written once.
 *
 * `api/_lib/db.ts` decides who is calling and returns one of four refusals. They are quoted here
 * because three different consumers need the same words: the server that returns them, the screen
 * that words them for a person, and the tests that prove the two still agree. A status that drifts
 * from the code that returns it is a client that retries an outage as if it were a bad password.
 *
 * What this file is not: a verifier. The Firebase lookup in `api/_lib/db.ts` stays the only place a
 * token becomes an identity, and nothing here decides whether a caller is who they claim to be.
 */

export interface ApiFailure {
  status: number;
  body: { error: string };
}

export const AUTH_FAILURE = {
  /** No `Authorization: Bearer` header at all. */
  missingCredentials: { status: 401, message: 'Authentication required.' },
  /** A header was sent and the provider refused it: expired, revoked, or forged. */
  invalidSession: { status: 401, message: 'Invalid or expired session.' },
  /** A real principal whose email was never verified. */
  unverifiedEmail: { status: 403, message: 'Verify your email address to continue.' },
  /** The verifier could not reach Identity Toolkit. Not the caller's fault, so not a 401. */
  unavailable: { status: 503, message: 'Authentication service is temporarily unavailable.' },
} as const;

export type AuthFailureReason = keyof typeof AUTH_FAILURE;

export function authenticationFailure(reason: AuthFailureReason): ApiFailure {
  const failure = AUTH_FAILURE[reason];
  return { status: failure.status, body: { error: failure.message } };
}

/**
 * A verified email is mandatory on every database and API identity, and there is no option that
 * relaxes it: `authenticateRequest` keeps its `requireVerifiedEmail` argument for source
 * compatibility and ignores it. The rule is stated here so a second caller cannot forget it.
 */
export function unverifiedEmailRefusal(emailVerified: boolean): ApiFailure | null {
  return emailVerified ? null : authenticationFailure('unverifiedEmail');
}
