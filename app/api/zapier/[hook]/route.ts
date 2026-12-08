import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { adapters } from "@/adapters";
import { deals, hookPosts } from "@/db/schema";
import { hookSecretOk } from "@/adapters/zapier/verify";
import { addPayment, setFinanceApproved } from "@/lib/payments";
import { toCents } from "@/lib/util";

// Zaps post here (see docs/ZAPS.md). Every raw post is kept first, so a bad one can be fixed and
// replayed; a post is handled once by its dedupe key. Hooks:
//   payment          { dealId | lightspeedSaleId, source, ref, amount }   e.g. a QuoteMachine or ACH payment
//   finance-approved { dealId | lightspeedSaleId, lender }
const HOOKS = ["payment", "finance-approved"] as const;
type Hook = (typeof HOOKS)[number];

export async function POST(req: Request, { params }: { params: Promise<{ hook: string }> }) {
  const { hook } = await params;
  if (!(HOOKS as readonly string[]).includes(hook)) return NextResponse.json({ ok: false, error: "Unknown hook." }, { status: 404 });
  if (!hookSecretOk(req.headers.get("x-hook-secret"))) return NextResponse.json({ ok: false, error: "Bad secret." }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: "Send JSON." }, { status: 400 }); }
  const db = await getDb();
  const dedupeKey = String(body.ref ?? body.id ?? "") || null;
  const [post] = await db.insert(hookPosts).values({ hook, body, dedupeKey }).onConflictDoNothing().returning();
  if (!post) return NextResponse.json({ ok: true, duplicate: true });

  const done = async (error: string | null, status = 200) => {
    await db.update(hookPosts).set({ handled: !error, error }).where(eq(hookPosts.id, post.id));
    return NextResponse.json(error ? { ok: false, error } : { ok: true }, { status });
  };

  const dealId = await findDeal(db, body);
  if (!dealId) return done("No deal matches this post. It is kept and can be replayed once the sale is in MyGCOFLA.", 202);
  if ((hook as Hook) === "finance-approved") { await setFinanceApproved(db, adapters(), dealId, "zapier"); return done(null); }
  let amount: number;
  try { amount = toCents(String(body.amount)); } catch { return done("amount isn't a number.", 400); }
  const source = ["ach", "check", "quotemachine", "finance"].includes(String(body.source)) ? (String(body.source) as "ach") : "zapier";
  const r = await addPayment(db, adapters(), { dealId, source, outsideId: String(body.ref ?? post.id), amountCents: amount, by: "zapier" });
  return done(r.ok ? null : r.message, r.ok ? 200 : 400);
}

async function findDeal(db: Awaited<ReturnType<typeof getDb>>, body: Record<string, unknown>) {
  if (typeof body.dealId === "string") {
    const [d] = await db.select({ id: deals.id }).from(deals).where(eq(deals.id, body.dealId));
    if (d) return d.id;
  }
  if (body.lightspeedSaleId != null) {
    const [d] = await db.select({ id: deals.id }).from(deals).where(and(eq(deals.lightspeedSaleId, String(body.lightspeedSaleId))));
    if (d) return d.id;
  }
  return null;
}
