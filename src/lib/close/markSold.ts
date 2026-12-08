// The sold-car close (phase 1). One press, Mark sold, runs a fixed set of checks (SSP's approve
// route pattern), then every step after it: DEQ row, commission line, owner record and QR, warranty
// form and registration, floor plan payoff, and the website delist once the sale is confirmed.
// Each step is safe to run again: runCloseSteps is called on Mark sold, on every payment refresh,
// and from the unit's page, and only does what is still missing.

import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  units, stores, customers, deals, dealUnits, payments, deqEntries, commissionLines, floorplanLines, listings,
  warrantyRegistrations, auditEvents, people,
} from "@/db/schema";
import type { Adapters } from "@/adapters";
import type { LsSale } from "@/adapters/lightspeed/types";
import { rulesFor } from "@/lib/rules";
import { draftCommission, gpCents } from "@/lib/commission";
import { approvedPlan } from "@/lib/commissionPlan";
import { isConfirmed, paymentState } from "@/lib/status";
import { runOutside, markStep } from "@/lib/journal";
import { transferOwner } from "@/lib/owner";
import { warrantyPlans } from "@/lib/warranty";
import { newId, payWednesday, serialKey, todayCentral } from "@/lib/util";
import type { Actor } from "@/lib/auth";

export type CheckFailure = { check: string; message: string };
export type MarkSoldResult =
  | { ok: true; dealId: string; steps: Awaited<ReturnType<typeof runCloseSteps>> }
  | { ok: false; failures: CheckFailure[] };

export type MarkSoldInput = {
  unitId: string;
  expectedVersion: number;        // the unit's version the page was showing: a stale page can't close
  lightspeedSaleId?: string;      // optional: when more than one sale carries the serial
  batteryAddOn?: boolean;
  lsvTires?: boolean;
};

const CAN_SELL = new Set(["owner", "manager", "sales", "office"]);

export async function checkMarkSold(db: Db, a: Adapters, actor: Actor | null, input: MarkSoldInput): Promise<{ failures: CheckFailure[]; sale: LsSale | null; unit: typeof units.$inferSelect | null }> {
  const failures: CheckFailure[] = [];
  const fail = (check: string, message: string) => failures.push({ check, message });

  if (!actor) { fail("signed_in", "Sign in first."); return { failures, sale: null, unit: null }; }
  if (!CAN_SELL.has(actor.role)) fail("role", "Your role can't mark carts sold.");
  if (!actor.lightspeedEmployeeId) fail("lightspeed_employee", "Your sign-in isn't linked to a Lightspeed employee yet. Michael links it on the Staff screen.");

  const [unit] = await db.select().from(units).where(eq(units.id, input.unitId));
  if (!unit) { fail("unit", "That cart isn't in MyGCOFLA."); return { failures, sale: null, unit: null }; }
  if (unit.state === "sold") fail("unit_state", "This cart is already marked sold.");
  else if (!["in_stock", "held"].includes(unit.state)) fail("unit_state", `This cart is ${unit.state.replace("_", " ")}, not for sale.`);
  if (unit.version !== input.expectedVersion) fail("stale", "This page is out of date: someone changed the cart. Reload and try again.");
  if (unit.costCents == null) fail("cost", "The cart has no cost on file, so GP and commission can't be worked out. Add it from the invoice.");

  // Re-read the sale live from Lightspeed, never from the copy.
  let sale: LsSale | null = null;
  try {
    sale = input.lightspeedSaleId ? await a.lightspeed.getSale(input.lightspeedSaleId) : await a.lightspeed.findSaleBySerial(unit.serial);
  } catch (e) {
    fail("lightspeed", `Couldn't read Lightspeed just now: ${e instanceof Error ? e.message : e}`);
  }
  if (!failures.some((f) => f.check === "lightspeed")) {
    if (!sale) fail("sale_found", `No Lightspeed sale carries serial ${unit.serial}. Ring it up in Lightspeed with the serial on the line first.`);
    else {
      if (sale.voided) fail("sale_voided", `Lightspeed sale ${sale.saleId} is voided.`);
      if (!sale.completed) fail("sale_open", `Lightspeed sale ${sale.saleId} isn't completed yet.`);
      const line = sale.lines.find((l) => l.serial && serialKey(l.serial) === serialKey(unit.serial));
      if (!line) fail("serial_match", `Sale ${sale.saleId} has no line with serial ${unit.serial}.`);
      else if (line.serial !== unit.serial) fail("serial_match", `The serial on sale ${sale.saleId} reads ${line.serial}, the cart reads ${unit.serial}. Fix the one that's wrong.`);
      if (!sale.customer) fail("customer", `Sale ${sale.saleId} has no customer on it.`);
      if (sale.subtotalCents <= 0) fail("totals", `Sale ${sale.saleId} totals $0.`);
      const [store] = await db.select().from(stores).where(eq(stores.id, unit.storeId));
      if (store?.lightspeedShopId && sale.shopId !== store.lightspeedShopId) fail("store", `The sale was rung up at another store (Lightspeed shop ${sale.shopId}), but the cart is at ${store.name}. Transfer the cart first.`);
      const [deal] = await db.select().from(deals).where(eq(deals.lightspeedSaleId, sale.saleId));
      if (deal) {
        const onDeal = await db.select().from(dealUnits).where(eq(dealUnits.dealId, deal.id));
        if (onDeal.some((d) => d.unitId === unit.id)) fail("already", "This sale is already closed for this cart.");
      }
    }
  }
  return { failures, sale, unit };
}

export async function markSold(db: Db, a: Adapters, actor: Actor | null, input: MarkSoldInput): Promise<MarkSoldResult> {
  const { failures, sale, unit } = await checkMarkSold(db, a, actor, input);
  if (failures.length || !sale || !unit || !actor) return { ok: false, failures };

  // The lock: the cart moves to sold only if nobody changed it since the page was drawn.
  const moved = await db.update(units).set({ state: "sold", version: unit.version + 1, updated: new Date() })
    .where(and(eq(units.id, unit.id), eq(units.version, input.expectedVersion), inArray(units.state, ["in_stock", "held"])))
    .returning({ id: units.id });
  if (!moved.length) return { ok: false, failures: [{ check: "stale", message: "Someone changed this cart a moment ago. Reload and try again." }] };

  const c = sale.customer!;
  await db.insert(customers).values({ id: newId("cus"), name: c.name, email: c.email, phone: c.phone, lightspeedCustomerId: c.id }).onConflictDoNothing();
  const [customer] = await db.select().from(customers).where(eq(customers.lightspeedCustomerId, c.id));

  // The salesperson is whoever rang it up in Lightspeed when we know them, else whoever pressed.
  const [rungBy] = sale.employeeId ? await db.select().from(people).where(eq(people.lightspeedEmployeeId, sale.employeeId)) : [];
  const line = sale.lines.find((l) => l.serial && serialKey(l.serial) === serialKey(unit.serial))!;

  await db.insert(deals).values({
    id: newId("deal"), storeId: unit.storeId, customerId: customer!.id, salespersonId: rungBy?.id ?? actor.id,
    lightspeedSaleId: sale.saleId, status: "sold", saleSubtotalCents: sale.subtotalCents, taxCents: sale.taxCents,
    saleTotalCents: sale.totalCents, discountCents: sale.discountCents, batteryAddOn: Boolean(input.batteryAddOn),
    lsvTires: Boolean(input.lsvTires ?? unit.isLsv), soldAt: sale.completedAt ? new Date(sale.completedAt) : new Date(),
  }).onConflictDoNothing();
  const [deal] = await db.select().from(deals).where(eq(deals.lightspeedSaleId, sale.saleId));
  await db.insert(dealUnits).values({ dealId: deal!.id, unitId: unit.id, lineCents: line.unitPriceCents * line.quantity }).onConflictDoNothing();
  await syncPayments(db, deal!.id, sale);
  await db.insert(auditEvents).values({ actor: actor.id, subject: `unit:${unit.id}`, action: "mark_sold", before: { state: unit.state }, after: { state: "sold", deal: deal!.id, sale: sale.saleId } });

  const steps = await runCloseSteps(db, a, deal!.id);
  return { ok: true, dealId: deal!.id, steps };
}

// Lightspeed payments into the deal, each counted once by its Lightspeed id.
export async function syncPayments(db: Db, dealId: string, sale: LsSale) {
  for (const p of sale.payments) {
    await db.insert(payments).values({ id: newId("pay"), dealId, source: "lightspeed", outsideId: p.id, amountCents: p.amountCents, receivedOn: p.at ? p.at.slice(0, 10) : null, state: "cleared" })
      .onConflictDoNothing();
  }
}

// Re-reads the deal's Lightspeed sale and moves anything the new payment state allows.
export async function refreshDeal(db: Db, a: Adapters, dealId: string) {
  const [deal] = await db.select().from(deals).where(eq(deals.id, dealId));
  if (!deal?.lightspeedSaleId) return null;
  const sale = await a.lightspeed.getSale(deal.lightspeedSaleId);
  if (sale) await syncPayments(db, dealId, sale);
  return runCloseSteps(db, a, dealId);
}

export async function runCloseSteps(db: Db, a: Adapters, dealId: string) {
  const [deal] = await db.select().from(deals).where(eq(deals.id, dealId));
  if (!deal) throw new Error(`No deal ${dealId}`);
  const [customer] = await db.select().from(customers).where(eq(customers.id, deal.customerId));
  const [seller] = await db.select().from(people).where(eq(people.id, deal.salespersonId));
  const pays = await db.select().from(payments).where(eq(payments.dealId, dealId));
  const pay = paymentState(deal, pays);
  const confirmed = isConfirmed(pay.state);
  const today = todayCentral();
  if (confirmed && !deal.confirmedAt) await db.update(deals).set({ confirmedAt: new Date() }).where(eq(deals.id, dealId));

  const lines = await db.select().from(dealUnits).where(eq(dealUnits.dealId, dealId));
  const report: Record<string, string> = { payment: pay.state };

  for (const dl of lines) {
    const [unit] = await db.select().from(units).where(eq(units.id, dl.unitId));
    if (!unit) continue;
    const [store] = await db.select().from(stores).where(eq(stores.id, unit.storeId));
    const rules = await rulesFor(db, unit.storeId);
    const subject = `unit:${unit.id}`;
    const cost = (unit.costCents ?? 0) + unit.prepCents;
    // A deal with more than one cart splits the sale by line; one cart takes the whole subtotal.
    const share = lines.length === 1 ? deal.saleSubtotalCents : dl.lineCents;
    const [floor] = await db.select().from(floorplanLines).where(eq(floorplanLines.unitId, unit.id));
    const floorToPay = floor ? floor.financedCents - floor.curtailments.filter((c) => c.paidAt).reduce((s, c) => s + c.amountCents, 0) : null;

    // 1. DEQ row, then its copy in the workbook while accounting still uses it.
    await db.insert(deqEntries).values({
      id: newId("deq"), dealId, unitId: unit.id, storeId: unit.storeId, saleDate: deal.soldAt.toISOString().slice(0, 10),
      serial: unit.serial, model: unit.model, customerName: customer?.name ?? "", salesperson: seller?.name ?? "",
      saleCents: share, costCents: cost, gpCents: gpCents(share, cost), lsvTires: deal.lsvTires, floorplanToPayCents: floorToPay,
    }).onConflictDoNothing();
    const [deq] = await db.select().from(deqEntries).where(and(eq(deqEntries.dealId, dealId), eq(deqEntries.unitId, unit.id)));
    if (deq && deq.workbookState !== "appended") {
      const out = await runOutside(db, { key: `${dealId}:${unit.id}:deq_workbook`, system: "graph", action: "append DEQ row", subject },
        () => a.deqWorkbook.append({ saleDate: deq.saleDate, store: store?.name ?? unit.storeId, serial: deq.serial, model: deq.model, customer: deq.customerName, salesperson: deq.salesperson, sale: deq.saleCents / 100, cost: deq.costCents / 100, gp: deq.gpCents / 100, lsvTires: deq.lsvTires, floorplanToPay: deq.floorplanToPayCents == null ? null : deq.floorplanToPayCents / 100 }));
      const ws = out.state === "done" ? "appended" : out.state === "not_connected" ? "not_connected" : "waiting";
      if (ws !== deq.workbookState) await db.update(deqEntries).set({ workbookState: ws }).where(eq(deqEntries.id, deq.id));
      report.deq_workbook = out.state;
    }

    // 2. Commission line, held until funds are confirmed. Approved or paid lines are never redrawn.
    const draft = draftCommission({ make: unit.make, saleSubtotalCents: share, discountCents: deal.discountCents, costCents: cost, batteryAddOn: deal.batteryAddOn, confirmed }, await approvedPlan(db, deal.salespersonId), rules.commission);
    const [line] = await db.select().from(commissionLines).where(and(eq(commissionLines.dealId, dealId), eq(commissionLines.personId, deal.salespersonId)));
    if (!line) {
      await db.insert(commissionLines).values({ id: newId("com"), dealId, personId: deal.salespersonId, rule: draft.rule, baseCents: draft.baseCents, amountCents: draft.amountCents, state: draft.state, week: draft.state === "ready" ? payWednesday(today) : null });
    } else if (!["approved", "paid"].includes(line.state) && (line.state !== draft.state || line.amountCents !== draft.amountCents)) {
      await db.update(commissionLines).set({ rule: draft.rule, baseCents: draft.baseCents, amountCents: draft.amountCents, state: draft.state, week: draft.state === "ready" ? payWednesday(today) : null }).where(eq(commissionLines.id, line.id));
    }
    report.commission = draft.state;

    // 3. Owner record, kept by the cart's serial: the cart moves from the store to the customer.
    // A QR sticker is optional (Michael, Dec 8) and never a step here.
    await transferOwner(db, unit.id, deal.customerId, dealId);
    await markStep(db, { key: `${dealId}:${unit.id}:owner`, system: "mygcofla", action: "owner transfer", subject }, "done", { serial: unit.serial });

    // 4. Floor plan payoff goes due.
    if (floor && floor.payoffState === "none") {
      await db.update(floorplanLines).set({ payoffState: "due", payoffCents: floorToPay }).where(eq(floorplanLines.id, floor.id));
    }

    // 5. Warranty: one registration per maker to register with, form printed from the unit page.
    const plans = warrantyPlans({ unit, owner: { name: customer?.name ?? "", email: customer?.email ?? null, phone: customer?.phone ?? null }, saleDate: deal.soldAt.toISOString().slice(0, 10), storeName: store?.name ?? unit.storeId }, rules.warrantyDeadlineDays);
    for (const p of plans) {
      await db.insert(warrantyRegistrations).values({ id: newId("war"), unitId: unit.id, dealId, make: p.make, how: p.how, portal: p.portal, fields: p.fields, deadline: p.deadline }).onConflictDoNothing();
    }

    // 6. Website: only once the sale is confirmed.
    const live = await db.select().from(listings).where(and(eq(listings.unitId, unit.id), eq(listings.state, "live")));
    for (const l of live) {
      if (!confirmed) { report.website = "waiting_on_confirmed_payment"; continue; }
      if (l.website !== a.website.name || !l.outsideId) {
        await db.update(listings).set({ lastError: `Listed on ${l.website}, which isn't the site connected now. Take it down by hand.` }).where(eq(listings.id, l.id));
        report.website = "manual";
        continue;
      }
      const out = await runOutside(db, { key: `${dealId}:${unit.id}:delist:${l.id}`, system: "website", action: `delist on ${l.website}`, subject, request: { outsideId: l.outsideId } },
        () => a.website.delist(l.outsideId!),
        a.website.supports.readBack ? async () => (await a.website.isLive(l.outsideId!)) === false : undefined);
      if (out.state === "done") await db.update(listings).set({ state: "delisted", lastSyncAt: new Date(), lastError: null }).where(eq(listings.id, l.id));
      else await db.update(listings).set({ lastError: out.error ?? `Delist ${out.state}` }).where(eq(listings.id, l.id));
      report.website = out.state;
    }
  }
  return report;
}
