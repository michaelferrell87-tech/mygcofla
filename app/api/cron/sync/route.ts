import { NextResponse } from "next/server";
import { gte } from "drizzle-orm";
import { getDb } from "@/db/client";
import { adapters } from "@/adapters";
import { deals } from "@/db/schema";
import { refreshDeal } from "@/lib/close/markSold";
import { replayWaitingPosts } from "@/lib/zapierHooks";

// Every 15 minutes (vercel.json): read each recent deal's sale from Lightspeed again, so payments
// taken there move the close forward (delist, commission, payoff) without anyone pressing a button.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ ok: false }, { status: 401 });
  const db = await getDb();
  const since = new Date(Date.now() - 45 * 864e5);
  const open = await db.select({ id: deals.id }).from(deals).where(gte(deals.soldAt, since));
  const results: { dealId: string; ok: boolean; error?: string }[] = [];
  for (const d of open) {
    try { await refreshDeal(db, adapters(), d.id); results.push({ dealId: d.id, ok: true }); }
    catch (e) { results.push({ dealId: d.id, ok: false, error: e instanceof Error ? e.message : String(e) }); }
  }
  // Zap posts (QuoteMachine payments) that arrived before their sale was in MyGCOFLA get another try.
  const replay = await replayWaitingPosts(db, adapters());
  return NextResponse.json({ ok: true, checked: results.length, failed: results.filter((r) => !r.ok), replay });
}
