// Payments Lightspeed doesn't carry: checks, ACH, QuoteMachine and lender funding are marked by a
// person, or posted by a Zap. Each one is counted once by its source and outside id.
// Dec 8 (Michael): a payment rung in Lightspeed counts as paid. ACH and QuoteMachine payments (and
// checks, which Alexis confirms too) stay pending until a payment confirmer (Alexis or Keelie, duty
// confirms_payments) or an owner confirms them. A confirmer who records one confirms it as they go.

import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { auditEvents, deals, payments } from "@/db/schema";
import type { Adapters } from "@/adapters";
import { newId } from "./util";
import { runCloseSteps } from "./close/markSold";

export type ManualPayment = { dealId: string; source: "check" | "ach" | "quotemachine" | "finance" | "zapier"; outsideId: string; amountCents: number; receivedOn?: string; by: string };

// A payment rung in Lightspeed counts once recorded. Everything else, lender funding included,
// waits for a payment confirmer (Alexis, Keelie or an owner) to confirm the funds arrived.
export const COUNTS_WHEN_RECORDED = ["lightspeed"];
export const canConfirmPayments = (a: { role: string; duties?: string[] } | null) => Boolean(a && (a.role === "owner" || a.duties?.includes("confirms_payments")));

export async function addPayment(db: Db, a: Adapters, p: ManualPayment & { byCanConfirm?: boolean }) {
  const [deal] = await db.select().from(deals).where(eq(deals.id, p.dealId));
  if (!deal) return { ok: false as const, message: "No such deal." };
  if (p.amountCents <= 0) return { ok: false as const, message: "The amount must be more than $0." };
  const ins = await db.insert(payments).values({ id: newId("pay"), dealId: p.dealId, source: p.source, outsideId: p.outsideId, amountCents: p.amountCents, receivedOn: p.receivedOn ?? null, state: COUNTS_WHEN_RECORDED.includes(p.source) || p.byCanConfirm ? "cleared" : "pending", markedBy: p.by })
    .onConflictDoNothing().returning();
  if (ins.length) await db.insert(auditEvents).values({ actor: p.by, subject: `deal:${p.dealId}`, action: "payment_added", after: { source: p.source, outsideId: p.outsideId, amountCents: p.amountCents } });
  const steps = await runCloseSteps(db, a, p.dealId);
  return { ok: true as const, counted: ins.length > 0, pending: ins[0]?.state === "pending", steps };
}

export async function confirmPayment(db: Db, a: Adapters, paymentId: string, by: { id: string; role: string; duties: string[] }) {
  if (!canConfirmPayments(by)) return { ok: false as const, message: "Only a payment confirmer or an owner confirms payments." };
  const [p] = await db.update(payments).set({ state: "cleared" }).where(and(eq(payments.id, paymentId), eq(payments.state, "pending"))).returning();
  if (!p) return { ok: false as const, message: "That payment isn't waiting on a confirmation." };
  await db.insert(auditEvents).values({ actor: by.id, subject: `deal:${p.dealId}`, action: "payment_confirmed", after: { source: p.source, outsideId: p.outsideId, amountCents: p.amountCents } });
  return { ok: true as const, steps: await runCloseSteps(db, a, p.dealId) };
}

export async function setFinanceApproved(db: Db, a: Adapters, dealId: string, by: string) {
  await db.update(deals).set({ financeApproved: true }).where(eq(deals.id, dealId));
  await db.insert(auditEvents).values({ actor: by, subject: `deal:${dealId}`, action: "finance_approved" });
  return runCloseSteps(db, a, dealId);
}
