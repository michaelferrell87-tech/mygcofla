// Owners, in place of Motorcode, kept by the cart (its serial). A transfer adds to the chain; nothing
// is deleted. A QR sticker is optional (Michael, Dec 8: scan sale carts and rentals, but never a
// required step like Motorcode): printing one makes a code that opens /q/<code>, which shows the cart
// to anyone and the owner's details only through the owner's private link.

import { timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { ownerRecords, qrCodes } from "@/db/schema";
import { newId, shortCode } from "./util";

export async function ensureQr(db: Db, unitId: string): Promise<string> {
  const [have] = await db.select().from(qrCodes).where(eq(qrCodes.unitId, unitId));
  if (have) return have.code;
  for (let i = 0; i < 5; i++) {
    const code = shortCode(8);
    const ins = await db.insert(qrCodes).values({ code, unitId }).onConflictDoNothing().returning();
    if (ins[0]) return code;
    const [again] = await db.select().from(qrCodes).where(eq(qrCodes.unitId, unitId));
    if (again) return again.code;
  }
  throw new Error("Couldn't make a QR code");
}

// Moves the cart to a new owner for a deal. Running it again for the same deal changes nothing.
export async function transferOwner(db: Db, unitId: string, toCustomerId: string, dealId: string) {
  const [already] = await db.select().from(ownerRecords).where(and(eq(ownerRecords.unitId, unitId), eq(ownerRecords.dealId, dealId)));
  if (already) return already;
  const [prev] = await db.select().from(ownerRecords).where(and(eq(ownerRecords.unitId, unitId), eq(ownerRecords.current, true)));
  if (prev) await db.update(ownerRecords).set({ current: false }).where(eq(ownerRecords.id, prev.id));
  const [rec] = await db.insert(ownerRecords).values({
    id: newId("own"), unitId, fromCustomerId: prev?.toCustomerId ?? null, toCustomerId, dealId, ownerToken: shortCode(16),
  }).returning();
  return rec!;
}

export async function currentOwner(db: Db, unitId: string) {
  const [rec] = await db.select().from(ownerRecords).where(and(eq(ownerRecords.unitId, unitId), eq(ownerRecords.current, true)));
  return rec ?? null;
}

// The owner's private link token, compared in constant time so it can't be guessed a letter at a time.
export function ownerTokenMatches(given: string | undefined, stored: string | null | undefined): boolean {
  if (!given || !stored) return false;
  const a = Buffer.from(given), b = Buffer.from(stored);
  return a.length === b.length && timingSafeEqual(a, b);
}
