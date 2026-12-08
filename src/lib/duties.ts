// Jobs that belong to a named person beyond their role. Dec 8 (Michael): Alexis Sanders confirms
// check and ACH payments and approves commission each week; Jordon Chargois gets the warranty
// registrations. Set on the person (people.duties) from config/staff.ts; nothing here sends mail.

import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { people } from "@/db/schema";

export const DUTIES = {
  confirms_payments: "Confirms check and ACH payments",
  approves_commission: "Approves commission plans and weekly commission",
  warranty_registrations: "Registers warranties",
} as const;
export type Duty = keyof typeof DUTIES;

// Which exception kinds wait on which duty, so the home list can say who.
export const DUTY_FOR_KIND: Record<string, Duty> = {
  commission_rule: "approves_commission",
  commission_plan: "approves_commission",
  commission_ready: "approves_commission",
  warranty_open: "warranty_registrations",
  payment_unconfirmed: "confirms_payments",
  payment_unmatched: "confirms_payments",
};

export async function holdersByDuty(db: Db): Promise<Record<string, string[]>> {
  const rows = await db.select({ name: people.name, duties: people.duties }).from(people).where(sql`${people.active} = true`);
  const out: Record<string, string[]> = {};
  for (const r of rows) for (const d of r.duties ?? []) (out[d] ??= []).push(r.name.split(" ")[0]!);
  return out;
}
