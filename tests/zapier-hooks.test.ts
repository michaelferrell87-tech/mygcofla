import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import { world, owner } from "./helpers";
import { markSold } from "@/lib/close/markSold";
import { receiveHook, replayWaitingPosts } from "@/lib/zapierHooks";
import { exceptions } from "@/lib/exceptions";
import { deals, payments, hookPosts } from "@/db/schema";

// What the QuoteMachine "payment received" Zap posts (docs/ZAPS.md).
const qmPost = (over: Record<string, unknown> = {}) => ({
  quotemachineInvoice: "INV-9001", source: "quotemachine", ref: "qm-tx-1", amount: "1649.45",
  status: "paid", method: "credit-card", customer: "Demo Buyer", ...over,
});

describe("QuoteMachine payments from Zapier", () => {
  it("keeps a payment that beats its sale, shows it on the home list, then applies it once the sale is in", async () => {
    const { db, a } = await world();
    const r1 = await receiveHook(db, a, "payment", qmPost());
    expect(r1).toMatchObject({ status: 202, ok: false });
    const before = await exceptions(db);
    expect(before.find((e) => e.kind === "payment_unmatched")).toMatchObject({ title: "QuoteMachine payment waiting on a sale", detail: "INV-9001 · Demo Buyer · $1,649.45 · credit-card" });

    const sold = await markSold(db, a, owner, { unitId: "unit_demo1", expectedVersion: 1 });
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    await db.update(deals).set({ quoteMachineInvoice: "inv-9001" }).where(eq(deals.id, sold.dealId));

    expect(await replayWaitingPosts(db, a)).toEqual({ waiting: 1, applied: 1 });
    const pays = await db.select().from(payments).where(eq(payments.source, "quotemachine"));
    expect(pays).toHaveLength(1);
    expect(pays[0]).toMatchObject({ outsideId: "qm-tx-1", amountCents: 164945, state: "pending" });
    const after = await exceptions(db);
    expect(after.some((e) => e.kind === "payment_unmatched")).toBe(false);
    expect(after.find((e) => e.kind === "payment_unconfirmed")?.detail).toMatch(/quotemachine qm-tx-1 · \$1,649\.45/);
    expect(await replayWaitingPosts(db, a)).toEqual({ waiting: 0, applied: 0 });
  });

  it("counts a transaction once and skips a declined charge", async () => {
    const { db, a } = await world();
    await receiveHook(db, a, "payment", qmPost());
    expect(await receiveHook(db, a, "payment", qmPost())).toMatchObject({ ok: true, duplicate: true });
    const declined = await receiveHook(db, a, "payment", qmPost({ ref: "qm-tx-2", status: "declined" }));
    expect(declined).toMatchObject({ status: 200, ok: true });
    const [kept] = await db.select().from(hookPosts).where(eq(hookPosts.dedupeKey, "qm-tx-2"));
    expect(kept!.handled).toBe(true);
    expect((await exceptions(db)).filter((e) => e.kind === "payment_unmatched")).toHaveLength(1);
  });
});
