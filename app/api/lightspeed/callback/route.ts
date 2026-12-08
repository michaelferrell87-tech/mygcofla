import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { appUrl } from "@/lib/appUrl";
import { finishConnect } from "@/lib/lightspeedConnect";

// Lightspeed sends the owner back here after they approve. The API client's redirect URI in
// Lightspeed's developer portal must be exactly <APP_URL>/api/lightspeed/callback.
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const r = await finishConnect(await getDb(), { code: q.get("code"), state: q.get("state"), error: q.get("error") });
  return NextResponse.redirect(`${await appUrl()}/lightspeed?msg=${encodeURIComponent(r.message)}`);
}
