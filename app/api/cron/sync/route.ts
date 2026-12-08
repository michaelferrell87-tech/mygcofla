import { NextResponse } from "next/server";
import { gte } from "drizzle-orm";
import { getDb } from "@/db/client";
import { adapters } from "@/adapters";
import { deals } from "@/db/schema";
import { refreshDeal } from "@/lib/close/markSold";

// Every 15 minutes during store hours (vercel.json, in UTC: 0-1 and 12-23 covers about 6 or 7 AM to
// 8 PM Central in both summer and winter): read each recent deal's sale from Lightspeed again, so
// payments taken there move the close forward (delist, commission, payoff) without anyone pressing a
// button. Nothing runs overnight, so the database can sleep; the first morning run catches up.
export const maxDuration = 300;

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
  const failed = results.filter((r) => !r.ok);
  // Logged so a failing run shows in Vercel's logs and alerts, not only in a response nobody reads.
  if (failed.length) console.error(`[cron/sync] ${failed.length} of ${results.length} deals failed`, failed);
  return NextResponse.json({ ok: true, checked: results.length, failed });
}
