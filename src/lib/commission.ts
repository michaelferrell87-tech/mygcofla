// Commission for a sold cart, from the salesperson's own approved plan. Pure: no database here.
// Sales tax never counts (the Lucky Services mistake), and a line only becomes "ready" once the
// deal's payment status is confirmed; until then it is "waiting on funds".

import type { CommissionRules } from "./rules";
import { tierFor, type PlanTerms } from "./commissionPlan";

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

export function draftCommission(i: CommissionInput, plan: PlanTerms | null, r: CommissionRules): CommissionDraft {
  // For makes on the list, the discount isn't taken off the GP commission is worked from.
  const noCut = r.discountDoesNotCut.some((m) => m.toLowerCase() === i.make.toLowerCase());
  const base = gpCents(i.saleSubtotalCents + (noCut ? i.discountCents : 0), i.costCents);
  const parts: string[] = [];
  let amount: number | null;
  if (!plan) {
    amount = null;
    parts.push(`GP ${cents(base)}; this salesperson has no approved commission plan yet`);
  } else {
    const t = tierFor(plan, base);
    if (t.flatCents != null) { amount = t.flatCents; parts.push(`flat ${cents(t.flatCents)} (GP ${cents(base)})`); }
    else { amount = Math.round((Math.max(base, 0) * (t.percent ?? 0)) / 100); parts.push(`${t.percent}% of GP ${cents(base)}`); }
  }
  if (noCut && i.discountCents) parts.push(`${i.make}: discount not taken off`);
  if (i.batteryAddOn && plan) {
    if (plan.batteryAddOnCents == null) { amount = null; parts.push("battery add-on isn't in this salesperson's plan"); }
    else if (amount != null) { amount += plan.batteryAddOnCents; parts.push(`battery add-on ${cents(plan.batteryAddOnCents)}`); }
  }
  const state = amount == null ? "needs_rule" : i.confirmed ? "ready" : "waiting_on_funds";
  return { baseCents: base, amountCents: amount, rule: parts.join("; "), state };
}

export function rentalCommission(rentalBeforeTaxAndDeliveryCents: number, personId: string, r: CommissionRules): number {
  if (r.noRentalCommission.includes(personId)) return 0;
  return Math.round((rentalBeforeTaxAndDeliveryCents * r.rentalPercent) / 100);
}

const cents = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// Weekly approval. Owners and whoever holds the approves_commission duty approve "ready" lines;
// approved lines are never redrawn by a later refresh (markSold step 2).
export const canApproveCommission = (a: { role: string; duties: string[] }) => a.role === "owner" || a.duties.includes("approves_commission");
