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
