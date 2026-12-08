import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { adapters } from "@/adapters";

// Anyone can open this, so a database error is logged, not shown (it can name the host).
// What is connected, for the home page and for a quick check after a deploy. No secrets, no data.
export async function GET() {
  let db = "ok";
  try { await (await getDb()).execute(sql`select 1`); } catch (e) { db = "failed"; console.error("[health] database check failed", e); }
  const a = adapters();
  return NextResponse.json({
    db, database: process.env.DATABASE_URL ? "neon" : "demo (in memory)",
    lightspeed: a.lightspeed.name, website: a.website.name, deqWorkbook: a.deqWorkbook.name,
    zapier: process.env.ZAPIER_HOOK_SECRET_SHA256 ? "secret set" : "not set",
  });
}
