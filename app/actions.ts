"use server";
// Server actions behind the buttons. Each one signs the actor in again, does one thing and redraws.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { adapters } from "@/adapters";
import { currentActor, seesMoney } from "@/lib/auth";
import { markSold, refreshDeal } from "@/lib/close/markSold";
import { publishUnit } from "@/lib/listing";
import { addPayment, setFinanceApproved } from "@/lib/payments";
import { receiveIntake, parseIntakeRows } from "@/lib/intake";
import { canMovePayoff, type PayoffState } from "@/lib/floorplan";
import { settle } from "@/lib/journal";
import { auditEvents, floorplanLines, units, warrantyRegistrations } from "@/db/schema";
import { toCents } from "@/lib/util";

const back = (unitId: string, msg?: string) => {
  revalidatePath(`/units/${unitId}`);
  redirect(`/units/${unitId}${msg ? `?msg=${encodeURIComponent(msg)}` : ""}`);
};

export async function markSoldAction(form: FormData) {
  const db = await getDb();
  const actor = await currentActor(db);
  const unitId = String(form.get("unitId"));
  const r = await markSold(db, adapters(), actor, {
    unitId, expectedVersion: Number(form.get("version")), batteryAddOn: form.get("batteryAddOn") === "on", lsvTires: form.get("lsvTires") === "on",
    lightspeedSaleId: String(form.get("saleId") || "") || undefined,
  });
  back(unitId, r.ok ? "Marked sold. Every step below is tracked until done." : r.failures.map((f) => f.message).join(" "));
}

export async function refreshAction(form: FormData) {
  const db = await getDb();
  if (!(await currentActor(db))) return;
  const unitId = String(form.get("unitId"));
  await refreshDeal(db, adapters(), String(form.get("dealId")));
  back(unitId, "Checked Lightspeed again.");
}

export async function publishAction(form: FormData) {
  const db = await getDb();
  const actor = await currentActor(db);
  if (!seesMoney(actor)) return;
  const unitId = String(form.get("unitId"));
  const r = await publishUnit(db, adapters(), unitId);
  back(unitId, r.message);
}

export async function setPriceAction(form: FormData) {
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor || !seesMoney(actor)) return;
  const unitId = String(form.get("unitId"));
  const [u] = await db.select().from(units).where(eq(units.id, unitId));
  if (!u) return;
  let price: number;
  try { price = toCents(String(form.get("price"))); } catch { return back(unitId, "That price isn't an amount."); }
  const photo = String(form.get("photo") || "").trim();
  const photos = photo ? [...u.photos, photo] : u.photos;
  const moved = await db.update(units).set({ priceCents: price, photos, version: u.version + 1, updated: new Date() }).where(and(eq(units.id, unitId), eq(units.version, Number(form.get("version"))))).returning();
  if (!moved.length) return back(unitId, "Someone changed this cart a moment ago. Reload and try again.");
  await db.insert(auditEvents).values({ actor: actor.id, subject: `unit:${unitId}`, action: "price_photos", before: { priceCents: u.priceCents, photos: u.photos.length }, after: { priceCents: price, photos: photos.length } });
  // A live listing follows the new price on its own.
  await publishUnit(db, adapters(), unitId).catch(() => null);
  back(unitId, "Saved.");
}

export async function paymentAction(form: FormData) {
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor || !["owner", "manager", "office"].includes(actor.role)) return;
  const unitId = String(form.get("unitId"));
  const dealId = String(form.get("dealId"));
  if (form.get("kind") === "finance") { await setFinanceApproved(db, adapters(), dealId, actor.id); return back(unitId, "Finance approval recorded."); }
  let amount: number;
  try { amount = toCents(String(form.get("amount"))); } catch { return back(unitId, "That amount isn't a number."); }
  const source = String(form.get("source")) as "check" | "ach" | "quotemachine";
  const r = await addPayment(db, adapters(), { dealId, source, outsideId: String(form.get("ref") || ""), amountCents: amount, by: actor.id });
  back(unitId, r.ok ? (r.counted ? "Payment recorded." : "That payment was already recorded.") : r.message);
}

export async function warrantyDoneAction(form: FormData) {
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor) return;
  const unitId = String(form.get("unitId"));
  await db.update(warrantyRegistrations).set({ registeredBy: actor.id, registeredAt: new Date() }).where(eq(warrantyRegistrations.id, String(form.get("id"))));
  back(unitId, "Marked registered.");
}

export async function payoffAction(form: FormData) {
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor || !["owner", "manager", "office"].includes(actor.role)) return;
  const unitId = String(form.get("unitId"));
  const [f] = await db.select().from(floorplanLines).where(eq(floorplanLines.id, String(form.get("id"))));
  const to = String(form.get("to")) as PayoffState;
  if (!f || !canMovePayoff(f.payoffState as PayoffState, to)) return back(unitId, "That payoff step isn't allowed from here.");
  await db.update(floorplanLines).set({ payoffState: to, ...(to === "sent_to_bank" ? { payoffSentAt: new Date() } : {}), ...(to === "cleared" ? { payoffClearedAt: new Date() } : {}) }).where(eq(floorplanLines.id, f.id));
  await db.insert(auditEvents).values({ actor: actor.id, subject: `unit:${unitId}`, action: "payoff", before: { state: f.payoffState }, after: { state: to } });
  back(unitId, "Payoff updated.");
}

export async function settleAction(form: FormData) {
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor || !["owner", "manager"].includes(actor.role)) return;
  await settle(db, String(form.get("key")), form.get("outcome") === "done" ? "done" : "waiting", actor.id);
  back(String(form.get("unitId")), "Step settled.");
}

export type IntakeState = { message: string; problems: { row: number; serial: string; message: string }[]; created: { unitId: string; serial: string; qr: string }[] } | null;

export async function intakeAction(_prev: IntakeState, form: FormData): Promise<IntakeState> {
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor || actor.role === "shop") return { message: "Your role can't receive invoices.", problems: [], created: [] };
  const parsed = parseIntakeRows(String(form.get("rows") || ""));
  if (parsed.problems.length) return { message: "Fix these lines first; nothing was saved.", problems: parsed.problems, created: [] };
  const r = await receiveIntake(db, adapters(), {
    storeId: String(form.get("store")), vendor: String(form.get("vendor")), invoiceNumber: String(form.get("invoice")).trim(),
    invoiceDate: String(form.get("date") || "") || undefined, lines: parsed.lines, by: actor.id,
  });
  revalidatePath("/units");
  return { message: `${r.created.length} cart${r.created.length === 1 ? "" : "s"} received.`, problems: r.problems, created: r.created };
}
