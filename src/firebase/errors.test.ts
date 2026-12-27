import { beforeEach, describe, expect, it, vi } from 'vitest';

const currentUser = { currentUser: null as unknown };

vi.mock('./config', () => ({ auth: currentUser }));

const { handleFirestoreError, OperationType, ServiceError } = await import('./errors');
const { formatAppError } = await import('../lib/errors');

/** The shape the API client throws: a plain error that carries the refusal's code and status. */
function apiRefusal(message: string, code: string, status: number) {
  const error = new Error(message) as Error & { code?: string; status?: number };
  error.code = code;
  error.status = status;
  return error;
}

describe('handleFirestoreError', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('keeps the refusal code and status instead of flattening them into a bare message', () => {
    const caught = () => {
      handleFirestoreError(
        apiRefusal('This is a demo workspace and cannot be changed.', 'DEMO_READ_ONLY', 403),
        OperationType.WRITE,
        'workspaces/x/companies/y',
      );
    };

    let thrown: unknown;
    try {
      caught();
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ServiceError);
    const service = thrown as InstanceType<typeof ServiceError>;
    expect(service.code).toBe('DEMO_READ_ONLY');
    expect(service.status).toBe(403);
    expect(service.message).toBe('This is a demo workspace and cannot be changed.');
    expect(service.payload.operationType).toBe(OperationType.WRITE);
    expect(service.payload.path).toBe('workspaces/x/companies/y');
    expect(service.payload.error).toBe('This is a demo workspace and cannot be changed.');
    expect(service.toPayloadJson()).toContain('operationType');
  });

  it("says the demo refusal in the owner's language rather than the generic sentence", () => {
    let thrown: unknown;
    try {
      handleFirestoreError(apiRefusal('demo refused', 'DEMO_READ_ONLY', 403), OperationType.UPDATE, null);
    } catch (error) {
      thrown = error;
    }

    const ar = formatAppError(thrown, 'ar');
    const en = formatAppError(thrown, 'en');
    expect(ar).toContain('مساحة تجريبية');
    expect(en).toContain('demo workspace');
    expect(ar).not.toContain('تعذّر إكمال العملية');
    expect(en).not.toContain('could not be completed');
  });

  it('still reports a coded failure with no message of its own without leaking the payload', () => {
    let thrown: unknown;
    try {
      handleFirestoreError(new Error('permission denied by rules'), OperationType.LIST, 'workspaces/x');
    } catch (error) {
      thrown = error;
    }

    const service = thrown as InstanceType<typeof ServiceError>;
    expect(service.code).toBeUndefined();
    expect(service.status).toBeUndefined();
    const en = formatAppError(thrown, 'en');
    expect(en).not.toContain('{');
  });

  it('passes a cancelled request on untouched, without logging it as a failure', () => {
    const aborted = new DOMException('signal is aborted without reason', 'AbortError');
    let thrown: unknown;
    try {
      handleFirestoreError(aborted, OperationType.LIST, 'workspaces/x/companies');
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBe(aborted);
    expect(console.error).not.toHaveBeenCalled();
  });
});
