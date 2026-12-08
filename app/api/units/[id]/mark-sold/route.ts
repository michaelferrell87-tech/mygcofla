import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { adapters } from "@/adapters";
import { currentActor } from "@/lib/auth";
import { markSold } from "@/lib/close/markSold";

// The same Mark sold the cart page uses, for a phone or a later Lightspeed-side button.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor) return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401 });
  let body: { expectedVersion?: number; lightspeedSaleId?: string; batteryAddOn?: boolean; lsvTires?: boolean };
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: "Send JSON." }, { status: 400 }); }
  if (typeof body.expectedVersion !== "number") return NextResponse.json({ ok: false, error: "expectedVersion is required." }, { status: 400 });
  const r = await markSold(db, adapters(), actor, { unitId: id, expectedVersion: body.expectedVersion, lightspeedSaleId: body.lightspeedSaleId, batteryAddOn: body.batteryAddOn, lsvTires: body.lsvTires });
  return NextResponse.json(r, { status: r.ok ? 200 : 409 });
}
