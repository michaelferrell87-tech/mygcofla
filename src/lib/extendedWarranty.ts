// Extended warranties sold with a cart. Kept by serial, shown on the owner record, and the customer
// gets a notice with the provider, policy number and dates. A notice is a draft until an owner or
// manager approves it; a person sends it and marks it sent. Nothing here sends anything.

import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { auditEvents, customers, dealUnits, deals, extendedWarranties, stores, units } from "@/db/schema";
import { daysBetween, newId } from "./util";

export type ExtendedWarrantyInput = {
  unitId: string; provider: string; policyNumber: string; coverage?: string;
  startDate: string; endDate?: string; termMonths?: number; priceCents?: number; by: string;
};

const ymd = /^\d{4}-\d{2}-\d{2}$/;

export function addMonths(start: string, months: number): string {
  const [y, m, d] = start.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d, last));
  return t.toISOString().slice(0, 10);
}

export async function addExtendedWarranty(db: Db, i: ExtendedWarrantyInput) {
  const provider = i.provider.trim(), policyNumber = i.policyNumber.trim();
  if (!provider || !policyNumber) return { ok: false as const, message: "Provider and policy number are both needed." };
  if (!ymd.test(i.startDate)) return { ok: false as const, message: "Start date is needed." };
  const endDate = i.endDate && ymd.test(i.endDate) ? i.endDate : i.termMonths ? addMonths(i.startDate, i.termMonths) : null;
  if (!endDate) return { ok: false as const, message: "Give an end date or a term in months." };
  if (endDate <= i.startDate) return { ok: false as const, message: "The end date must be after the start date." };
  const [u] = await db.select().from(units).where(eq(units.id, i.unitId));
  if (!u) return { ok: false as const, message: "No such cart." };
  const [du] = await db.select().from(dealUnits).where(eq(dealUnits.unitId, u.id));
  const [deal] = du ? await db.select().from(deals).where(eq(deals.id, du.dealId)) : [];
  const termMonths = i.termMonths ?? Math.round(daysBetween(i.startDate, endDate) / 30.44);
  const [row] = await db.insert(extendedWarranties).values({
    id: newId("xw"), unitId: u.id, serial: u.serial, dealId: deal?.id ?? null, customerId: deal?.customerId ?? null,
    provider, policyNumber, coverage: i.coverage?.trim() || null, startDate: i.startDate, endDate, termMonths, priceCents: i.priceCents ?? null, addedBy: i.by,
  }).onConflictDoNothing().returning();
  if (!row) return { ok: false as const, message: `Policy ${policyNumber} from ${provider} is already on file.` };
  await db.insert(auditEvents).values({ actor: i.by, subject: `unit:${u.id}`, action: "extended_warranty_added", after: { provider, policyNumber, startDate: i.startDate, endDate } });
  return { ok: true as const, warranty: row };
}

// The customer notice, as plain text for a person to read, approve and send.
export function noticeText(w: { provider: string; policyNumber: string; coverage: string | null; startDate: string; endDate: string; termMonths: number | null },
  cart: { make: string; model: string; modelYear: number | null; serial: string }, customerName: string, storeName: string): { subject: string; body: string } {
  const longDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  const cartName = [cart.modelYear, cart.make, cart.model].filter(Boolean).join(" ");
  return {
    subject: `Your extended warranty for your ${cart.make} ${cart.model}`,
    body: [
      `Hi ${customerName},`,
      "",
      `Thank you for your purchase. Here are the details of the extended warranty on your ${cartName} (serial ${cart.serial}):`,
      "",
      `Provider: ${w.provider}`,
      `Policy number: ${w.policyNumber}`,
      ...(w.coverage ? [`Coverage: ${w.coverage}`] : []),
      `Starts: ${longDate(w.startDate)}`,
      `Ends: ${longDate(w.endDate)}${w.termMonths ? ` (${w.termMonths} months)` : ""}`,
      "",
      "Please keep this for your records. If you need service under the warranty, call us and have your policy number ready.",
      "",
      `Golf Cars of Louisiana, ${storeName}`,
    ].join("\n"),
  };
}

export async function noticeFor(db: Db, warrantyId: string) {
  const [w] = await db.select().from(extendedWarranties).where(eq(extendedWarranties.id, warrantyId));
  if (!w) return null;
  const [u] = await db.select().from(units).where(eq(units.id, w.unitId));
  const [c] = w.customerId ? await db.select().from(customers).where(eq(customers.id, w.customerId)) : [];
  const [s] = u ? await db.select().from(stores).where(eq(stores.id, u.storeId)) : [];
  if (!u) return null;
  return { warranty: w, to: c?.email ?? null, customerName: c?.name ?? "there", ...noticeText(w, u, c?.name ?? "there", s?.name ?? "") };
}

// draft -> approved (owner or manager) -> sent (whoever sent it marks it). No step sends mail.
export async function moveNotice(db: Db, warrantyId: string, to: "approved" | "sent", by: { id: string; role: string }) {
  const [w] = await db.select().from(extendedWarranties).where(eq(extendedWarranties.id, warrantyId));
  if (!w) return { ok: false as const, message: "No such warranty." };
  if (to === "approved") {
    if (!["owner", "manager"].includes(by.role)) return { ok: false as const, message: "An owner or manager approves customer notices." };
    if (w.noticeState !== "draft") return { ok: false as const, message: "This notice isn't a draft." };
    await db.update(extendedWarranties).set({ noticeState: "approved", noticeApprovedBy: by.id, noticeApprovedAt: new Date() }).where(and(eq(extendedWarranties.id, w.id), eq(extendedWarranties.noticeState, "draft")));
  } else {
    if (!["owner", "manager", "office"].includes(by.role)) return { ok: false as const, message: "The office marks customer notices sent." };
    if (w.noticeState !== "approved") return { ok: false as const, message: "Approve the notice before marking it sent." };
    await db.update(extendedWarranties).set({ noticeState: "sent", noticeSentBy: by.id, noticeSentAt: new Date() }).where(and(eq(extendedWarranties.id, w.id), eq(extendedWarranties.noticeState, "approved")));
  }
  await db.insert(auditEvents).values({ actor: by.id, subject: `unit:${w.unitId}`, action: `ext_warranty_notice_${to}`, after: { policyNumber: w.policyNumber } });
  return { ok: true as const };
}

export const END_REMINDER_DAYS = 30;
