// Floor plan per cart: days on floor, the next curtailment, and the payoff after a sale.
// DLL's "Sent to Bank" means scheduled, not paid, so a payoff goes due -> sent_to_bank -> cleared.

import type { Curtailment } from "@/db/schema";
import { daysBetween } from "./util";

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
