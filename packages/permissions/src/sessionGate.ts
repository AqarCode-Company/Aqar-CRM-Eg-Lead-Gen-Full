/**
 * What a data route shows while the session is being decided.
 *
 * Every app gate answers the same three questions in the same order: is the session known yet, is
 * the app configured at all, and is somebody signed in. They were answered in thirty-odd gate
 * components, each with its own copy of the order, and one of them had already drifted: the
 * growth-operations sign-in gate rendered the sign-in card before the session was known, which is
 * how a signed-in person sees a sign-in form for a frame.
 *
 * The order is the rule, so it is written once:
 *   1. the session is not known yet -> say nothing data-backed (loading);
 *   2. the host has no Firebase configuration -> say that, rather than an empty page;
 *   3. nobody is signed in -> the sign-in screen or the sign-in route, per app;
 *   4. otherwise the route may render.
 *
 * This is a UI contract, not an authorization decision. It decides what a visitor sees; it never
 * decides what they may read. Every read behind these gates goes to the central API, which verifies
 * the token itself and refuses on its own.
 */

export type SessionGate<TUser> =
  | { state: 'loading' }
  | { state: 'unconfigured' }
  | { state: 'signed-out' }
  | { state: 'ready'; user: TUser };

export interface SessionGateInput<TUser> {
  authReady: boolean;
  user: TUser | null;
  /**
   * `false` when the host is missing a required Firebase value. An app that has no configuration
   * state to report omits it, and is treated as configured.
   */
  authConfigured?: boolean;
}

export function resolveSessionGate<TUser>(input: SessionGateInput<TUser>): SessionGate<TUser> {
  if (!input.authReady) return { state: 'loading' };
  if (input.authConfigured === false) return { state: 'unconfigured' };
  const user = input.user;
  if (user === null || user === undefined) return { state: 'signed-out' };
  return { state: 'ready', user };
}
