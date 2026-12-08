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
import { addPayment, canConfirmPayments, confirmPayment, setFinanceApproved } from "@/lib/payments";
import { receiveIntake, parseIntakeRows } from "@/lib/intake";
import { addFloorplanLine, canMovePayoff, type PayoffState } from "@/lib/floorplan";
import { submitPlan, decidePlan, type Tier } from "@/lib/commissionPlan";
import { canApproveCommission } from "@/lib/commission";
import { settle } from "@/lib/journal";
import { auditEvents, commissionLines, floorplanLines, units, warrantyRegistrations } from "@/db/schema";
import { toCents } from "@/lib/util";
import { addExtendedWarranty, moveNotice } from "@/lib/extendedWarranty";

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
  const r = await addPayment(db, adapters(), { dealId, source, outsideId: String(form.get("ref") || ""), amountCents: amount, by: actor.id, byCanConfirm: canConfirmPayments(actor) });
  back(unitId, r.ok ? (!r.counted ? "That payment was already recorded." : r.pending ? "Payment recorded. It counts once Alexis or Keelie confirms it." : "Payment recorded.") : r.message);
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

export type IntakeState = { message: string; problems: { row: number; serial: string; message: string }[]; created: { unitId: string; serial: string }[] } | null;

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

const OFFICE_ROLES = ["owner", "manager", "office"];

export async function extendedWarrantyAction(form: FormData) {
  const db = await getDb();
  const actor = await currentActor(db);
  const unitId = String(form.get("unitId"));
  if (!actor || !OFFICE_ROLES.includes(actor.role)) return back(unitId, "The office adds extended warranties.");
  const term = Number(form.get("termMonths") || 0);
  let priceCents: number | undefined;
  try { priceCents = form.get("price") ? toCents(String(form.get("price"))) : undefined; } catch { return back(unitId, "That price isn't an amount."); }
  const r = await addExtendedWarranty(db, {
    unitId, provider: String(form.get("provider") ?? ""), policyNumber: String(form.get("policyNumber") ?? ""),
    coverage: String(form.get("coverage") ?? ""), startDate: String(form.get("startDate") ?? ""),
    endDate: String(form.get("endDate") ?? "") || undefined, termMonths: term > 0 ? term : undefined, priceCents, by: actor.id,
  });
  back(unitId, r.ok ? "Extended warranty added. The customer notice is a draft until an owner or manager approves it." : r.message);
}

export async function noticeAction(form: FormData) {
  const db = await getDb();
  const actor = await currentActor(db);
  const unitId = String(form.get("unitId"));
  if (!actor) return back(unitId, "Sign in first.");
  const to = form.get("to") === "sent" ? "sent" : "approved";
  const r = await moveNotice(db, String(form.get("id")), to, actor);
  back(unitId, r.ok ? (to === "approved" ? "Notice approved. Send it from your mail, then mark it sent." : "Marked sent.") : r.message);
}

export async function floorplanAction(form: FormData) {
  const db = await getDb();
  const actor = await currentActor(db);
  const unitId = String(form.get("unitId"));
  if (!actor || !OFFICE_ROLES.includes(actor.role)) return back(unitId, "The office puts carts on the floor plan.");
  let financed: number;
  try { financed = toCents(String(form.get("financed"))); } catch { return back(unitId, "The financed amount isn't a number."); }
  const r = await addFloorplanLine(db, {
    unitId, lender: String(form.get("lender")), transactionNumber: String(form.get("txn") ?? ""), floorDate: String(form.get("floorDate") ?? ""),
    financedCents: financed, interestStart: String(form.get("interestStart") ?? "") || undefined, rateNote: String(form.get("rateNote") ?? ""), by: actor.id,
  });
  back(unitId, r.ok ? "Floor plan line added." : r.message);
}

const toCentsOrNull = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); return s === "" ? null : toCents(s); };

export async function planSubmitAction(form: FormData) {
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor) redirect("/signin");
  const tiers: Tier[] = [];
  try {
    for (let i = 0; i < 4; i++) {
      const from = String(form.get(`from${i}`) ?? "").trim();
      const flat = toCentsOrNull(form.get(`flat${i}`));
      const pct = String(form.get(`pct${i}`) ?? "").trim();
      if (i > 0 && from === "" && flat == null && pct === "") continue;
      tiers.push({ fromGpCents: i === 0 ? 0 : toCents(from || "0"), flatCents: flat, percent: pct === "" ? null : Number(pct) });
    }
  } catch { redirect(`/commission/mine?msg=${encodeURIComponent("One of the amounts isn't a number.")}`); }
  const r = await submitPlan(db, actor!.id, { tiers, batteryAddOnCents: toCentsOrNull(form.get("battery")), note: String(form.get("note") ?? "").trim() || undefined });
  revalidatePath("/commission/mine");
  redirect(`/commission/mine?msg=${encodeURIComponent(r.ok ? "Sent to the commission approver. It counts once it's approved." : r.message)}`);
}

export async function planDecideAction(form: FormData) {
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor) redirect("/signin");
  const decision = form.get("decision") === "sent_back" ? "sent_back" : "approved";
  const r = await decidePlan(db, String(form.get("id")), actor!, decision, String(form.get("note") ?? ""));
  revalidatePath("/commission");
  redirect(`/commission?msg=${encodeURIComponent(r.ok ? (decision === "approved" ? "Plan approved. Open commission lines are worked out again on the next Lightspeed check." : "Sent back with your note.") : r.message)}`);
}

export async function commissionApproveAction(form: FormData) {
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor || !canApproveCommission(actor)) redirect(`/commission?msg=${encodeURIComponent("Only the commission approver or an owner approves commission.")}`);
  const ids = form.getAll("id").map(String);
  let n = 0;
  for (const id of ids) {
    const [c] = await db.select().from(commissionLines).where(and(eq(commissionLines.id, id), eq(commissionLines.state, "ready")));
    if (!c || c.personId === actor!.id) continue;     // nobody approves their own commission
    await db.update(commissionLines).set({ state: "approved" }).where(and(eq(commissionLines.id, id), eq(commissionLines.state, "ready")));
    await db.insert(auditEvents).values({ actor: actor!.id, subject: `deal:${c.dealId}`, action: "commission_approved", after: { lineId: id, amountCents: c.amountCents } });
    n++;
  }
  revalidatePath("/commission");
  redirect(`/commission?msg=${encodeURIComponent(`${n} line${n === 1 ? "" : "s"} approved.`)}`);
}

export async function confirmPaymentAction(form: FormData) {
  const db = await getDb();
  const actor = await currentActor(db);
  const unitId = String(form.get("unitId"));
  if (!actor) return back(unitId, "Sign in first.");
  const r = await confirmPayment(db, adapters(), String(form.get("id")), actor);
  back(unitId, r.ok ? "Payment confirmed." : r.message);
}
