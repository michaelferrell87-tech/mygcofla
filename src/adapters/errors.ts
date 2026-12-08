// How an outside system can fail, so the journal knows whether a retry is safe.

// The system isn't set up yet (no keys, no docs). Nothing was sent. Safe to run later.
export class NotConnectedError extends Error {
  constructor(public system: string, message: string) { super(message); this.name = "NotConnectedError"; }
}

// The system answered and said no. Nothing changed there. Safe to retry once the cause is fixed.
export class RefusedError extends Error {
  constructor(public system: string, message: string, public status?: number) { super(message); this.name = "RefusedError"; }
}

// Anything else (timeout, dropped connection, 5xx after sending) may or may not have changed the
// outside system. The journal marks it uncertain, and only a read-back or a person settles it.
