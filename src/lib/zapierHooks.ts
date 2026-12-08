// Zaps post into MyGCOFLA (docs/ZAPS.md). Every raw post is kept first, so a bad one can be fixed
// and replayed; a post is handled once by its dedupe key. A payment that matches no deal yet stays
// on the home list ("QuoteMachine payment waiting on a sale") and is applied by replayWaitingPosts
// once the sale is in MyGCOFLA. Hooks:
//   payment          { dealId | lightspeedSaleId | quotemachineInvoice, source, ref, amount, status? }
//   finance-approved { dealId | lightspeedSaleId | quotemachineInvoice, lender }

import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import type { Adapters } from "@/adapters";
import { deals, hookPosts } from "@/db/schema";
import { addPayment, setFinanceApproved } from "./payments";
import { dollars, toCents } from "./util";

export const HOOKS = ["payment", "finance-approved"] as const;
export type Hook = (typeof HOOKS)[number];
export type HookReply = { status: number; ok: boolean; error?: string; duplicate?: boolean };
type Body = Record<string, unknown>;

export const NO_DEAL = "No deal matches this post. It is kept and is applied once the sale is in MyGCOFLA.";
const SOURCES = ["ach", "check", "quotemachine", "finance"] as const;
const str = (v: unknown) => (v == null ? "" : String(v).trim());

export async function receiveHook(db: Db, a: Adapters, hook: Hook, body: Body): Promise<HookReply> {
  const dedupeKey = str(body.ref ?? body.id) || null;
  const [post] = await db.insert(hookPosts).values({ hook, body, dedupeKey }).onConflictDoNothing().returning();
  if (!post) return { status: 200, ok: true, duplicate: true };
  return applyPost(db, a, post);
}

// Applies one kept post and records the outcome on it.
export async function applyPost(db: Db, a: Adapters, post: { id: number; hook: string; body: unknown }): Promise<HookReply> {
  const body = (post.body ?? {}) as Body;
  const done = async (error: string | null, status = 200): Promise<HookReply> => {
    await db.update(hookPosts).set({ handled: !error, error }).where(eq(hookPosts.id, post.id));
    return error ? { status, ok: false, error } : { status, ok: true };
  };
  // A declined or still-processing card charge is not a payment.
  const st = str(body.status).toLowerCase();
  if (post.hook === "payment" && st && st !== "paid") return done(null);
  const dealId = await findDeal(db, body);
  if (!dealId) return done(NO_DEAL, 202);
  if (post.hook === "finance-approved") { await setFinanceApproved(db, a, dealId, "zapier"); return done(null); }
  let amount: number;
  try { amount = toCents(str(body.amount)); } catch { return done("amount isn't a number.", 400); }
  const source = (SOURCES as readonly string[]).includes(str(body.source)) ? (str(body.source) as "ach") : "zapier";
  const r = await addPayment(db, a, { dealId, source, outsideId: str(body.ref) || String(post.id), amountCents: amount, by: "zapier" });
  return done(r.ok ? null : r.message, r.ok ? 200 : 400);
}

// Posts that were waiting on a sale get another try (the 15-minute sync runs this).
export async function replayWaitingPosts(db: Db, a: Adapters) {
  const waiting = await db.select().from(hookPosts).where(and(eq(hookPosts.handled, false), eq(hookPosts.error, NO_DEAL)));
  let applied = 0;
  for (const p of waiting) if ((await applyPost(db, a, p)).ok) applied++;
  return { waiting: waiting.length, applied };
}

export async function findDeal(db: Db, body: Body): Promise<string | null> {
  const tries: [unknown, (v: string) => ReturnType<typeof eq>][] = [
    [body.dealId, (v) => eq(deals.id, v)],
    [body.lightspeedSaleId, (v) => eq(deals.lightspeedSaleId, v)],
    [body.quotemachineInvoice, (v) => sql`upper(${deals.quoteMachineInvoice}) = ${v.toUpperCase()}`],
  ];
  for (const [v, where] of tries) {
    if (!str(v)) continue;
    const [d] = await db.select({ id: deals.id }).from(deals).where(where(str(v)));
    if (d) return d.id;
  }
  return null;
}

// One line for the home list: what a waiting post is, in words.
export function describePost(body: Body): string {
  const ref = str(body.quotemachineInvoice) || str(body.lightspeedSaleId) || str(body.dealId) || "no sale given";
  const who = str(body.customer);
  const amt = str(body.amount);
  let money = "";
  try { if (amt) money = dollars(toCents(amt)); } catch { money = amt; }
  return [ref, who, money, str(body.method)].filter(Boolean).join(" · ");
}
