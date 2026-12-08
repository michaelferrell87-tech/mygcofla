import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { adapters } from "@/adapters";
import { connections } from "@/lib/connections";

// What is connected, for the home page and for a quick check after a deploy. No secrets, no data.
export async function GET() {
  let db = "ok";
  try { await (await getDb()).execute(sql`select 1`); } catch (e) { db = e instanceof Error ? e.message : "failed"; }
  const a = adapters();
  const conn = await connections(getDb(), a);   // never throws; no account name here, this route is public
  return NextResponse.json({
    db, database: process.env.DATABASE_URL ? "neon" : "demo (in memory)",
    lightspeed: conn.lightspeed, website: conn.website, deqWorkbook: conn.deqWorkbook,
    zapier: process.env.ZAPIER_HOOK_SECRET_SHA256 ? "secret set" : "not set",
  });
}
