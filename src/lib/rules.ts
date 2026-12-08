// Store rules with their starting values. The rule table can override any of these per store
// ("*" for all stores) from the admin screen; the values here are only the defaults.
// Sources: inventory-intake-workflow rules, the commission talk in Michael's channels (Nov-Dec 2026).

import { and, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { rules as rulesTable } from "@/db/schema";

export type CommissionRules = {
  // GP under this pays a flat amount
  flatUnderGpCents: number;
  flatAmountCents: number;
  // GP at or over the threshold: percent of GP. null = not on file yet, so the line waits on a person.
  overGpPercent: number | null;
  // added when the deal sold a battery upgrade. null = amount not on file yet.
  batteryAddOnCents: number | null;
  // rentals: percent of the rental before tax and delivery
  rentalPercent: number;
  // people who get no rental commission (person ids)
  noRentalCommission: string[];
  // makes whose commission is not cut when a discount is given
  discountDoesNotCut: string[];
};

export type Rules = {
  prepCents: number;                 // added to invoice base at intake, counted once
  newCarTaxClassFor: string[];       // LSVs and these models use the New Car tax class
  commission: CommissionRules;
  sitDays: Record<string, number>;   // days a unit may sit in a state before it is flagged
  floorplanWarnDays: number;         // flag a floored unit this many days before its next curtailment
  warrantyDeadlineDays: Record<string, number>;   // make -> days after sale to register
};

export const DEFAULT_RULES: Rules = {
  prepCents: 20000,
  newCarTaxClassFor: ["LSV", "HuntVe 4 Forward"],
  commission: {
    flatUnderGpCents: 300000,
    flatAmountCents: 20000,
    overGpPercent: null,
    batteryAddOnCents: null,
    rentalPercent: 7,
    noRentalCommission: [],
    discountDoesNotCut: ["HuntVe"],
  },
  sitDays: { in_stock_unpriced: 3, sold_unconfirmed: 7, listed_after_sale: 1, payoff_due: 3, payoff_sent: 5, warranty_open: 7 },
  floorplanWarnDays: 14,
  warrantyDeadlineDays: { "Eco Battery": 60 },
};

const KEYS = ["prepCents", "newCarTaxClassFor", "commission", "sitDays", "floorplanWarnDays", "warrantyDeadlineDays"] as const;

export async function rulesFor(db: Db, storeId: string): Promise<Rules> {
  const rows = await db.select().from(rulesTable).where(and(inArray(rulesTable.storeId, ["*", storeId]), inArray(rulesTable.key, [...KEYS])));
  const out: Rules = structuredClone(DEFAULT_RULES);
  // "*" first, then the store's own, so a store rule wins
  for (const r of rows.sort((a, b) => (a.storeId === "*" ? -1 : 1) - (b.storeId === "*" ? -1 : 1))) {
    const k = r.key as keyof Rules;
    const cur = out[k];
    (out as Record<string, unknown>)[k] = cur && typeof cur === "object" && !Array.isArray(cur) ? { ...cur, ...(r.value as object) } : r.value;
  }
  return out;
}

export async function setRule(db: Db, storeId: string, key: (typeof KEYS)[number], value: unknown, by: string, note?: string) {
  await db.insert(rulesTable).values({ storeId, key, value, note, updatedBy: by })
    .onConflictDoUpdate({ target: [rulesTable.storeId, rulesTable.key], set: { value, note, updatedBy: by, updated: new Date() } });
}

