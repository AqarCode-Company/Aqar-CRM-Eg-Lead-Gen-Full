/**
 * Invalidates older asynchronous loads when a newer load starts or a screen unmounts.
 * This is a state-commit guard, not a network cancellation primitive.
 */
export function createRequestSequenceGuard() {
  let sequence = 0;

  return {
    begin(): number {
      sequence += 1;
      return sequence;
    },
    isCurrent(requestId: number): boolean {
      return requestId === sequence;
    },
    invalidate(): void {
      sequence += 1;
    },
  };
}

export type RequestSequenceGuard = ReturnType<typeof createRequestSequenceGuard>;

/**
 * Aborts the previous transport request whenever a newer load starts.
 * Pair this with createRequestSequenceGuard: abort is best-effort, while the
 * sequence guard remains the final protection against stale state commits.
 */
export function createAbortableRequestController() {
  let controller: AbortController | null = null;

  return {
    begin(): AbortSignal {
      controller?.abort();
      controller = new AbortController();
      return controller.signal;
    },
    abort(): void {
      controller?.abort();
      controller = null;
    },
  };
}

export type AbortableRequestController = ReturnType<typeof createAbortableRequestController>;
