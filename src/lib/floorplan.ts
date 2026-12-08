// Floor plan per cart: days on floor, the next curtailment, and the payoff after a sale.
// DLL's "Sent to Bank" means scheduled, not paid, so a payoff goes due -> sent_to_bank -> cleared.

import type { Curtailment } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { auditEvents, floorplanLines, units } from "@/db/schema";
import { daysBetween, newId } from "./util";

// Floor plan lenders, per cart. Dec 8 (Michael): DLL, VGM and Kawasaki are three separate lenders. DLL is
// the default on a new line; add a lender here when one comes on.
export const LENDERS = ["DLL", "VGM", "Kawasaki"] as const;
export const DEFAULT_LENDER = LENDERS[0];

export async function addFloorplanLine(db: Db, i: { unitId: string; lender: string; transactionNumber?: string; floorDate: string; financedCents: number; interestStart?: string; rateNote?: string; curtailments?: Curtailment[]; by: string }) {
  if (!(LENDERS as readonly string[]).includes(i.lender)) return { ok: false as const, message: "Pick DLL, VGM or Kawasaki." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.floorDate)) return { ok: false as const, message: "Floor date is needed." };
  if (!(i.financedCents > 0)) return { ok: false as const, message: "Financed amount is needed." };
  const [u] = await db.select().from(units).where(eq(units.id, i.unitId));
  if (!u) return { ok: false as const, message: "No such cart." };
  const [row] = await db.insert(floorplanLines).values({ id: newId("fp"), unitId: u.id, storeId: u.storeId, lender: i.lender, transactionNumber: i.transactionNumber?.trim() || null, floorDate: i.floorDate, financedCents: i.financedCents, interestStart: i.interestStart || null, rateNote: i.rateNote?.trim() || null, curtailments: i.curtailments ?? [], confirmedBy: i.by }).onConflictDoNothing().returning();
  if (!row) return { ok: false as const, message: "That transaction is already on this cart." };
  await db.insert(auditEvents).values({ actor: i.by, subject: `unit:${u.id}`, action: "floorplan_added", after: { lender: i.lender, transactionNumber: i.transactionNumber } });
  return { ok: true as const, line: row };
}

export type PayoffState = "none" | "due" | "sent_to_bank" | "cleared";

const NEXT: Record<PayoffState, PayoffState[]> = {
  none: ["due"],
  due: ["sent_to_bank", "cleared"],
  sent_to_bank: ["cleared", "due"],   // back to due if the bank bounced it
  cleared: [],
};

export function canMovePayoff(from: PayoffState, to: PayoffState) {
  return NEXT[from].includes(to);
}

export type FloorView = {
  daysOnFloor: number;
  daysUntilInterest: number | null;
  nextCurtailment: Curtailment | null;
  daysToNextCurtailment: number | null;
  pastTerm: boolean;            // a curtailment date has passed unpaid
  warn: boolean;                // next curtailment inside the warning window
};

export function floorView(line: { floorDate: string; interestStart: string | null; curtailments: Curtailment[] }, today: string, warnDays: number): FloorView {
  const open = line.curtailments.filter((c) => !c.paidAt).sort((a, b) => a.due.localeCompare(b.due));
  const next = open[0] ?? null;
  const daysToNext = next ? daysBetween(today, next.due) : null;
  return {
    daysOnFloor: Math.max(0, daysBetween(line.floorDate, today)),
    daysUntilInterest: line.interestStart ? daysBetween(today, line.interestStart) : null,
    nextCurtailment: next,
    daysToNextCurtailment: daysToNext,
    pastTerm: daysToNext != null && daysToNext < 0,
    warn: daysToNext != null && daysToNext >= 0 && daysToNext <= warnDays,
  };
}
