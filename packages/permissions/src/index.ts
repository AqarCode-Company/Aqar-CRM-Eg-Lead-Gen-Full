/**
 * The permission vocabulary shared by the server and the screens.
 *
 * Two things live here, and they are deliberately different in kind:
 *
 *   * `./authBoundary` and `./workspaceRules` state the rules the central API already enforces, so
 *     the executor, the tests and any future handler quote one set of statuses and codes instead of
 *     each carrying a copy. They decide nothing on the client: the server verifies the token and
 *     scopes the write, and a value imported from here grants nobody anything.
 *   * `./sessionGate` is the UI contract for a data route, and it is imported through its own
 *     subpath so a server module never pulls a screen decision into its graph.
 *
 * Nothing here reads the environment, holds a secret, verifies a token or talks to Firebase. That
 * is what makes it safe to import from either side; the verifier stays in `api/_lib/db.ts`.
 */
export {
  AUTH_FAILURE,
  authenticationFailure,
  unverifiedEmailRefusal,
  type ApiFailure,
  type AuthFailureReason,
} from './authBoundary';
export {
  FOREIGN_WORKSPACE_CONFLICT,
  demoFlagWriteRefusal,
  demoWorkspaceWriteRefusal,
  ownershipWriteRefusal,
  selfScopedDeleteRefusal,
  selfScopedRecordRefusal,
  type WriteRefusal,
} from './workspaceRules';
