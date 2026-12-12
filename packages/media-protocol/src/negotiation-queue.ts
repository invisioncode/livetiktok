export class StaleAttemptError extends Error {
  readonly sessionId: string;
  readonly expectedAttemptId: number;
  readonly actualAttemptId: number;

  constructor(sessionId: string, expectedAttemptId: number, actualAttemptId: number) {
    super(
      `Stale negotiation attempt ${expectedAttemptId} for session ${sessionId} (active attempt ${actualAttemptId})`,
    );
    this.name = "StaleAttemptError";
    this.sessionId = sessionId;
    this.expectedAttemptId = expectedAttemptId;
    this.actualAttemptId = actualAttemptId;
  }
}

export class SerializedSessionQueue {
  private readonly tails = new Map<string, Promise<unknown>>();
  private readonly attempts = new Map<string, number>();

  beginAttempt(sessionId: string): number {
    const next = (this.attempts.get(sessionId) ?? 0) + 1;
    this.attempts.set(sessionId, next);
    return next;
  }

  getAttempt(sessionId: string): number {
    return this.attempts.get(sessionId) ?? 0;
  }

  invalidate(sessionId: string): void {
    this.beginAttempt(sessionId);
    this.tails.delete(sessionId);
  }

  enqueue<T>(
    sessionId: string,
    attemptId: number,
    operation: () => Promise<T>,
  ): Promise<T> {
    if (!this.attempts.has(sessionId)) {
      this.attempts.set(sessionId, attemptId);
    }

    const previous = this.tails.get(sessionId) ?? Promise.resolve();
    const run = previous.then(async () => {
      const currentAttempt = this.attempts.get(sessionId) ?? 0;
      if (attemptId !== currentAttempt) {
        throw new StaleAttemptError(sessionId, attemptId, currentAttempt);
      }
      const result = await operation();
      const postAttempt = this.attempts.get(sessionId) ?? 0;
      if (attemptId !== postAttempt) {
        throw new StaleAttemptError(sessionId, attemptId, postAttempt);
      }
      return result;
    });

    const settledTail = run.then(
      () => undefined,
      () => undefined,
    );
    this.tails.set(sessionId, settledTail);
    return run;
  }
}
