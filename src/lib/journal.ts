// One journal for every step that reaches outside the app. From Work-Hub's queue: claim, call the
// outside system, record what came back. The key makes the step happen once: running it again
// returns the first result. An unclear result stays "uncertain" and is never retried blindly.

import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { journal } from "@/db/schema";
import { NotConnectedError, RefusedError } from "@/adapters/errors";

export type StepState = "waiting" | "claimed" | "done" | "failed" | "uncertain" | "not_connected" | "skipped";

export type StepSpec = { key: string; system: string; action: string; subject?: string; request?: unknown };

export type StepOutcome<T> = { state: StepState; result?: T; error?: string; reused: boolean };

// States a step may be (re)started from. "uncertain" and "claimed" are not on it on purpose.
const STARTABLE: StepState[] = ["waiting", "failed", "not_connected"];
const STALE_CLAIM_MS = 10 * 60 * 1000;

export async function runOutside<T>(
  db: Db,
  spec: StepSpec,
  call: () => Promise<T>,
  verify?: (result: T) => Promise<boolean>,
): Promise<StepOutcome<T>> {
  await db.insert(journal).values({ key: spec.key, system: spec.system, action: spec.action, subject: spec.subject, state: "waiting", request: spec.request ?? null })
    .onConflictDoNothing();
  const [row] = await db.select().from(journal).where(eq(journal.key, spec.key));
  if (!row) throw new Error(`journal row ${spec.key} missing`);
  if (row.state === "done" || row.state === "skipped") return { state: row.state, result: row.result as T, reused: true };
  if (row.state === "claimed" && row.claimedAt && Date.now() - row.claimedAt.getTime() > STALE_CLAIM_MS) {
    // Someone started it and never wrote back: we can't know whether it reached the system.
    await db.update(journal).set({ state: "uncertain", error: "Started and never finished; check the outside system before running again." }).where(and(eq(journal.key, spec.key), eq(journal.state, "claimed")));
    return { state: "uncertain", reused: true };
  }
  if (!STARTABLE.includes(row.state as StepState)) return { state: row.state as StepState, error: row.error ?? undefined, reused: true };

  // Before external: claim it. Only one caller wins the claim.
  const claimed = await db.update(journal)
    .set({ state: "claimed", claimedAt: new Date(), attempts: sql`${journal.attempts} + 1`, request: spec.request ?? row.request })
    .where(and(eq(journal.key, spec.key), inArray(journal.state, STARTABLE)))
    .returning({ key: journal.key });
  if (!claimed.length) return { state: "claimed", reused: true };

  let result: T;
  try {
    result = await call();
  } catch (e) {
    const state: StepState = e instanceof NotConnectedError ? "not_connected" : e instanceof RefusedError ? "failed" : "uncertain";
    const error = e instanceof Error ? e.message : String(e);
    await finish(db, spec.key, state, null, error);
    return { state, error, reused: false };
  }
  // After external: read back where the system lets us, before calling it done.
  let ok = true;
  if (verify) { try { ok = await verify(result); } catch { ok = false; } }
  await finish(db, spec.key, ok ? "done" : "uncertain", result, ok ? null : "Sent, but reading it back didn't show the change.");
  return { state: ok ? "done" : "uncertain", result, reused: false };
}

// A step that happens inside the app only (no outside call) still gets a journal row, so the
// unit's page lists every step of the close in one place.
export async function markStep(db: Db, spec: StepSpec, state: StepState, result?: unknown, error?: string) {
  await db.insert(journal).values({ key: spec.key, system: spec.system, action: spec.action, subject: spec.subject, state, request: spec.request ?? null, result: result ?? null, error: error ?? null, finishedAt: new Date() })
    .onConflictDoUpdate({ target: journal.key, set: { state, result: result ?? null, error: error ?? null, finishedAt: new Date() } });
}

// A person settles an uncertain step after checking the outside system.
export async function settle(db: Db, key: string, outcome: "done" | "waiting", by: string) {
  await db.update(journal).set({ state: outcome, error: outcome === "done" ? `Marked done by ${by}` : `Cleared to run again by ${by}`, finishedAt: new Date() })
    .where(and(eq(journal.key, key), inArray(journal.state, ["uncertain", "claimed", "failed"])));
}

async function finish(db: Db, key: string, state: StepState, result: unknown, error: string | null) {
  await db.update(journal).set({ state, result: result ?? null, error, finishedAt: new Date() }).where(eq(journal.key, key));
}

export async function stepsFor(db: Db, subject: string) {
  return db.select().from(journal).where(eq(journal.subject, subject));
}
