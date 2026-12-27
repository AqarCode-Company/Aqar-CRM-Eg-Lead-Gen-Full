import { auth } from './config';
import { markDataLayerRejection } from '../lib/dataLayerRejection';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

/**
 * What a failed service call is thrown as.
 *
 * The log payload is kept on the error, and so are the code and status the API sent, because the screen
 * decides what to say from those: a demo workspace refusal (`DEMO_READ_ONLY`) is said in the owner's
 * language, while a wrapped payload with no code is reported as a plain failure. Wrapping everything in
 * a bare `Error` with only a JSON message threw that away, so every refusal reached the toast as the
 * same generic sentence.
 *
 * The message is the original one, so `error.message` still reads like the failure it was.
 */
export class ServiceError extends Error {
  readonly code?: string;
  readonly status?: number;
  readonly payload: FirestoreErrorInfo;

  constructor(payload: FirestoreErrorInfo, code?: string, status?: number) {
    super(payload.error);
    this.name = 'ServiceError';
    this.code = code;
    this.status = status;
    this.payload = payload;
  }

  /** The log line, unchanged in shape from the payload this wrapper has always written. */
  toPayloadJson(): string {
    return JSON.stringify(this.payload);
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  // A caller that cancelled its own request has not failed. It is passed on as it came: not logged as
  // an error, and not marked as a data-layer failure, which would let it blank a route.
  if (typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError') throw error;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  const source = (typeof error === 'object' && error !== null ? error : {}) as {
    code?: unknown;
    status?: unknown;
  };
  const code = typeof source.code === 'string' && source.code ? source.code : undefined;
  const status = typeof source.status === 'number' ? source.status : undefined;
  // The wrapper is a new Error, so the mark the transport put on the failure has to be carried over:
  // this is still our data layer failing, and a screen that was never handled the rejection is where
  // it has to be said. See `lib/dataLayerRejection`.
  throw markDataLayerRejection(new ServiceError(errInfo, code, status));
}
