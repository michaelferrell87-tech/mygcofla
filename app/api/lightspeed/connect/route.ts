import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { currentActor } from "@/lib/auth";
import { appUrl } from "@/lib/appUrl";
import { beginConnect } from "@/lib/lightspeedConnect";

// The Connect button on the Lightspeed screen posts here; an owner is sent to Lightspeed to approve
// read-only access. Lightspeed sends them back to ../callback.
export async function POST() {
  const db = await getDb();
  const r = await beginConnect(db, await currentActor(db));
  if (r.ok) return NextResponse.redirect(r.url, 303);
  return NextResponse.redirect(`${await appUrl()}/lightspeed?msg=${encodeURIComponent(r.message)}`, 303);
}
