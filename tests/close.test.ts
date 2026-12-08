import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import { world, owner, shop } from "./helpers";
import { markSold, refreshDeal } from "@/lib/close/markSold";
import { addPayment, confirmPayment } from "@/lib/payments";
import { receiveIntake } from "@/lib/intake";
import { publishUnit } from "@/lib/listing";
import { exceptions } from "@/lib/exceptions";
import { units, deqEntries, commissionLines, listings, ownerRecords, floorplanLines, warrantyRegistrations, journal, qrCodes, payments } from "@/db/schema";
import { GcrWebsite } from "@/adapters/website/gcr";
import { GraphDeqWorkbook } from "@/adapters/graph/deq";

describe("Mark sold", () => {
  it("refuses a shop role, a stale page, and a serial Lightspeed doesn't have", async () => {
    const { db, a } = await world();
    const r1 = await markSold(db, a, shop, { unitId: "unit_demo1", expectedVersion: 1 });
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.failures.map((f) => f.check)).toEqual(expect.arrayContaining(["role", "lightspeed_employee"]));
    const r2 = await markSold(db, a, owner, { unitId: "unit_demo1", expectedVersion: 9 });
    expect(!r2.ok && r2.failures.some((f) => f.check === "stale")).toBe(true);
    const r3 = await markSold(db, a, owner, { unitId: "unit_demo2", expectedVersion: 1 });
    expect(!r3.ok && r3.failures.some((f) => f.check === "sale_found")).toBe(true);
  });

  it("stops on a serial that differs only by a typo-ish dash", async () => {
    const { db, a, lightspeed } = await world();
    lightspeed.sales.get("70001")!.lines[0]!.serial = "DEMOONW-0001";
    const r = await markSold(db, a, owner, { unitId: "unit_demo1", expectedVersion: 1 });
    expect(!r.ok && r.failures.find((f) => f.check === "serial_match")?.message).toMatch(/reads DEMOONW-0001/);
  });

  it("closes a half-paid sale, holds commission and the delist, then finishes when paid", async () => {
    const { db, a, website, deqWorkbook, lightspeed } = await world();
    const r = await markSold(db, a, owner, { unitId: "unit_demo1", expectedVersion: 1 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [u] = await db.select().from(units).where(eq(units.id, "unit_demo1"));
    expect(u!.state).toBe("sold");
    const [deq] = await db.select().from(deqEntries);
    expect(deq).toMatchObject({ gpCents: 1499500 - 1170000, salesperson: "Demo Salesperson", workbookState: "appended" });
    expect(deqWorkbook.rows).toHaveLength(1);
    const [com] = await db.select().from(commissionLines);
    expect(com).toMatchObject({ state: "needs_rule", personId: "p_sales" });   // GP $3,295 is over the flat threshold, no rate on file
    expect((await db.select().from(ownerRecords))[0]!.current).toBe(true);
    expect((await db.select().from(qrCodes)).length).toBe(0);   // QR is optional: the close never makes one
    expect((await db.select().from(floorplanLines).where(eq(floorplanLines.id, "fp_demo1")))[0]!.payoffState).toBe("due");
    expect((await db.select().from(warrantyRegistrations))[0]).toMatchObject({ make: "Club Car", how: "portal" });
    // Deposit only: the cart stays on the website
    expect(website.live.has("fake-demo-1")).toBe(true);
    expect(r.steps.website).toBe("waiting_on_confirmed_payment");

    // Balance comes in through Lightspeed: the next refresh takes it down.
    lightspeed.pay("70001", "pay-2", 1149450);
    await refreshDeal(db, a, r.dealId);
    expect(website.live.has("fake-demo-1")).toBe(false);
    expect((await db.select().from(listings))[0]!.state).toBe("delisted");

    // Running everything again changes nothing.
    await refreshDeal(db, a, r.dealId);
    expect(deqWorkbook.rows).toHaveLength(1);
    expect((await db.select().from(ownerRecords)).length).toBe(1);
    const again = await markSold(db, a, owner, { unitId: "unit_demo1", expectedVersion: 2 });
    expect(again.ok).toBe(false);
  });

  it("an ACH payment waits for a confirmer, then confirms the deal the same way", async () => {
    const { db, a, website } = await world();
    const r = await markSold(db, a, owner, { unitId: "unit_demo1", expectedVersion: 1 });
    if (!r.ok) throw new Error("close failed");
    const first = await addPayment(db, a, { dealId: r.dealId, source: "ach", outsideId: "1043", amountCents: 1149450, by: "p_sales" });
    expect(first.ok && first.counted && first.pending).toBe(true);
    expect(website.live.has("fake-demo-1")).toBe(true);                     // not counted yet, still listed
    const [p] = await db.select().from(payments).where(eq(payments.outsideId, "1043"));
    expect((await confirmPayment(db, a, p!.id, { id: "p_sales", role: "sales", duties: [] })).ok).toBe(false);
    expect((await confirmPayment(db, a, p!.id, { id: "p_office", role: "office", duties: ["confirms_payments"] })).ok).toBe(true);
    const dup = await addPayment(db, a, { dealId: r.dealId, source: "ach", outsideId: "1043", amountCents: 1149450, by: "p_owner" });
    expect(dup.ok && dup.counted).toBe(false);
    expect(website.live.has("fake-demo-1")).toBe(false);
  });

  it("with GCR and Graph not connected, the close still finishes and says what waits", async () => {
    const { db, a, lightspeed } = await world();
    lightspeed.pay("70001", "pay-2", 1149450);
    await db.update(listings).set({ website: "gcr" });
    const r = await markSold(db, { ...a, website: new GcrWebsite(), deqWorkbook: new GraphDeqWorkbook() }, owner, { unitId: "unit_demo1", expectedVersion: 1 });
    if (!r.ok) throw new Error("close failed");
    expect(r.steps.deq_workbook).toBe("not_connected");
    expect(r.steps.website).toBe("not_connected");
    expect((await db.select().from(deqEntries))[0]!.workbookState).toBe("not_connected");
    const list = await exceptions(db);
    expect(list.some((e) => e.kind === "listed_after_sale")).toBe(true);
  });

  it("an unclear delist stays uncertain and is not sent twice", async () => {
    const { db, a, lightspeed, website } = await world();
    lightspeed.pay("70001", "pay-2", 1149450);
    let calls = 0;
    const flaky = Object.assign(Object.create(website), { delist: async () => { calls++; throw new Error("socket hang up"); }, isLive: website.isLive.bind(website), supports: website.supports, name: "fake" });
    const r = await markSold(db, { ...a, website: flaky }, owner, { unitId: "unit_demo1", expectedVersion: 1 });
    if (!r.ok) throw new Error("close failed");
    expect(r.steps.website).toBe("uncertain");
    await refreshDeal(db, { ...a, website: flaky }, r.dealId);
    expect(calls).toBe(1);
    expect((await db.select().from(journal).where(eq(journal.state, "uncertain"))).length).toBe(1);
    expect((await exceptions(db)).some((e) => e.kind === "step_unclear")).toBe(true);
  });
});

describe("intake and listing", () => {
  it("receives an invoice, adds prep once, catches a duplicate, prints QR", async () => {
    const { db, a } = await world();
    const r = await receiveIntake(db, a, { storeId: "westlake", vendor: "Club Car", invoiceNumber: "INV-1", by: "p_owner", lines: [
      { serial: "NEW0000001", make: "Club Car", model: "Onward 4PL", costCents: 1100000 },
      { serial: "DEMO-HVE-0002", make: "HuntVe", model: "Crew", costCents: 1 },
    ] });
    expect(r.created).toHaveLength(1);
    expect(r.problems.map((p) => p.serial)).toEqual(expect.arrayContaining(["DEMO-HVE-0002", "NEW0000001"]));
    const [u] = await db.select().from(units).where(eq(units.serial, "NEW0000001"));
    expect(u).toMatchObject({ costCents: 1100000, prepCents: 20000 });
    const again = await receiveIntake(db, a, { storeId: "westlake", vendor: "Club Car", invoiceNumber: "INV-1", by: "p_owner", lines: [] });
    expect(again.problems[0]!.message).toMatch(/already received/);
  });

  it("publishes in one press once price and photos are in, and refuses before", async () => {
    const { db, a, website } = await world();
    const no = await publishUnit(db, a, "unit_demo2");
    expect(no.ok).toBe(false);
    await db.update(units).set({ priceCents: 1599500, photos: ["/demo/cart.svg"] }).where(eq(units.id, "unit_demo2"));
    const yes = await publishUnit(db, a, "unit_demo2");
    expect(yes.ok).toBe(true);
    expect([...website.live.values()].some((p) => p.stockNumber === "DEMO-HVE-0002")).toBe(true);
  });
});
