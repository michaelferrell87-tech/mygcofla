// Payments Lightspeed doesn't carry: checks, ACH, QuoteMachine and lender funding are marked by a
// person, or posted by a Zap. Each one is counted once by its source and outside id.

import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { auditEvents, deals, payments } from "@/db/schema";
import type { Adapters } from "@/adapters";
import { newId } from "./util";
import { runCloseSteps } from "./close/markSold";

export type ManualPayment = { dealId: string; source: "check" | "ach" | "quotemachine" | "finance" | "zapier"; outsideId: string; amountCents: number; receivedOn?: string; by: string };

export async function addPayment(db: Db, a: Adapters, p: ManualPayment) {
  const [deal] = await db.select().from(deals).where(eq(deals.id, p.dealId));
  if (!deal) return { ok: false as const, message: "No such deal." };
  if (p.amountCents <= 0) return { ok: false as const, message: "The amount must be more than $0." };
  const ins = await db.insert(payments).values({ id: newId("pay"), dealId: p.dealId, source: p.source, outsideId: p.outsideId, amountCents: p.amountCents, receivedOn: p.receivedOn ?? null, state: "cleared", markedBy: p.by })
    .onConflictDoNothing().returning();
  if (ins.length) await db.insert(auditEvents).values({ actor: p.by, subject: `deal:${p.dealId}`, action: "payment_added", after: { source: p.source, outsideId: p.outsideId, amountCents: p.amountCents } });
  const steps = await runCloseSteps(db, a, p.dealId);
  return { ok: true as const, counted: ins.length > 0, steps };
}

export async function setFinanceApproved(db: Db, a: Adapters, dealId: string, by: string) {
  await db.update(deals).set({ financeApproved: true }).where(eq(deals.id, dealId));
  await db.insert(auditEvents).values({ actor: by, subject: `deal:${dealId}`, action: "finance_approved" });
  return runCloseSteps(db, a, dealId);
}
