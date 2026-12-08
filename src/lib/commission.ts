// Commission for a sold cart, from the rules on file. Pure: no database here.
// Sales tax never counts (the Lucky Services mistake), and a line only becomes "ready" once the
// deal's payment status is confirmed; until then it is "waiting on funds".

import type { CommissionRules } from "./rules";

export type CommissionInput = {
  make: string;
  saleSubtotalCents: number;     // before tax
  discountCents: number;
  costCents: number;             // invoice base + prep
  batteryAddOn: boolean;
  confirmed: boolean;
};

export type CommissionDraft = { baseCents: number; amountCents: number | null; rule: string; state: "waiting_on_funds" | "ready" | "needs_rule" };

export function gpCents(saleSubtotalCents: number, costCents: number) {
  return saleSubtotalCents - costCents;
}

export function draftCommission(i: CommissionInput, r: CommissionRules): CommissionDraft {
  // For makes on the list, the discount isn't taken off the GP commission is worked from.
  const noCut = r.discountDoesNotCut.some((m) => m.toLowerCase() === i.make.toLowerCase());
  const base = gpCents(i.saleSubtotalCents + (noCut ? i.discountCents : 0), i.costCents);
  const parts: string[] = [];
  let amount: number | null;
  if (base < r.flatUnderGpCents) {
    amount = r.flatAmountCents;
    parts.push(`flat ${cents(r.flatAmountCents)} (GP under ${cents(r.flatUnderGpCents)})`);
  } else if (r.overGpPercent != null) {
    amount = Math.round((base * r.overGpPercent) / 100);
    parts.push(`${r.overGpPercent}% of GP ${cents(base)}`);
  } else {
    amount = null;
    parts.push(`GP ${cents(base)} is over ${cents(r.flatUnderGpCents)} and no rate is on file`);
  }
  if (noCut && i.discountCents) parts.push(`${i.make}: discount not taken off`);
  if (i.batteryAddOn) {
    if (r.batteryAddOnCents == null) { amount = null; parts.push("battery add-on amount not on file"); }
    else if (amount != null) { amount += r.batteryAddOnCents; parts.push(`battery add-on ${cents(r.batteryAddOnCents)}`); }
  }
  const state = amount == null ? "needs_rule" : i.confirmed ? "ready" : "waiting_on_funds";
  return { baseCents: base, amountCents: amount, rule: parts.join("; "), state };
}

export function rentalCommission(rentalBeforeTaxAndDeliveryCents: number, personId: string, r: CommissionRules): number {
  if (r.noRentalCommission.includes(personId)) return 0;
  return Math.round((rentalBeforeTaxAndDeliveryCents * r.rentalPercent) / 100);
}

const cents = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
