import { describe, it, expect } from "vitest";
import { draftCommission, rentalCommission } from "@/lib/commission";
import { checkTerms, decidePlan, needsPlan, submitPlan, approvedPlan, describeTerms, type PlanTerms } from "@/lib/commissionPlan";
import { DEFAULT_RULES } from "@/lib/rules";
import { world } from "./helpers";

const r = DEFAULT_RULES.commission;
const base = { make: "Club Car", discountCents: 0, batteryAddOn: false, confirmed: true };
// A sample plan: $200 flat under $3,000 GP, 10% of GP from $3,000, $100 per battery add-on.
const plan: PlanTerms = { tiers: [{ fromGpCents: 0, flatCents: 20000, percent: null }, { fromGpCents: 300000, flatCents: null, percent: 10 }], batteryAddOnCents: 10000 };

describe("commission", () => {
  it("pays from the salesperson's own plan, tax never counted", () => {
    expect(draftCommission({ ...base, saleSubtotalCents: 1200000, costCents: 1000000 }, plan, r)).toMatchObject({ baseCents: 200000, amountCents: 20000, state: "ready" });
    expect(draftCommission({ ...base, saleSubtotalCents: 1600000, costCents: 1200000 }, plan, r).amountCents).toBe(40000);
    expect(draftCommission({ ...base, batteryAddOn: true, saleSubtotalCents: 1600000, costCents: 1200000 }, plan, r).amountCents).toBe(50000);
  });
  it("waits on funds until the deal is confirmed", () => {
    expect(draftCommission({ ...base, confirmed: false, saleSubtotalCents: 1200000, costCents: 1000000 }, plan, r).state).toBe("waiting_on_funds");
  });
  it("needs a rule when there's no approved plan, or the plan has no battery add-on", () => {
    expect(draftCommission({ ...base, saleSubtotalCents: 1600000, costCents: 1200000 }, null, r)).toMatchObject({ amountCents: null, state: "needs_rule" });
    expect(draftCommission({ ...base, batteryAddOn: true, saleSubtotalCents: 1200000, costCents: 1000000 }, { ...plan, batteryAddOnCents: null }, r).state).toBe("needs_rule");
  });
  it("doesn't cut HuntVe commission for a discount", () => {
    expect(draftCommission({ ...base, make: "HuntVe", saleSubtotalCents: 1250000, discountCents: 50000, costCents: 1000000 }, plan, r).baseCents).toBe(300000);
  });
  it("rentals pay 7% before tax and delivery, except people on the no-rental list", () => {
    expect(rentalCommission(100000, "p1", r)).toBe(7000);
    expect(rentalCommission(100000, "p1", { ...r, noRentalCommission: ["p1"] })).toBe(0);
  });
});

describe("commission plans", () => {
  it("checks the tiers", () => {
    expect(checkTerms(plan)).toBeNull();
    expect(checkTerms({ ...plan, tiers: [{ fromGpCents: 100, flatCents: 1, percent: null }] })).toMatch(/start at \$0/);
    expect(checkTerms({ ...plan, tiers: [{ fromGpCents: 0, flatCents: 1, percent: 5 }] })).toMatch(/not both/);
    expect(describeTerms(plan)).toContain("10% of GP");
  });
  it("asks salespeople and managers only, and counts a plan only once someone else approves it", async () => {
    const { db } = await world();
    expect(await needsPlan(db, { id: "p_sales", role: "sales" })).toBe(true);
    expect(await needsPlan(db, { id: "p_shop", role: "shop" })).toBe(false);
    expect(await needsPlan(db, { id: "p_owner", role: "owner" })).toBe(false);
    const s = await submitPlan(db, "p_sales", plan);
    if (!s.ok) throw new Error(s.message);
    expect(await needsPlan(db, { id: "p_sales", role: "sales" })).toBe(false);
    expect(await approvedPlan(db, "p_sales")).toBeNull();
    expect((await decidePlan(db, s.plan.id, { id: "p_sales", role: "sales", duties: ["approves_commission"] }, "approved")).ok).toBe(false);  // own plan
    expect((await decidePlan(db, s.plan.id, { id: "p_x", role: "office", duties: [] }, "approved")).ok).toBe(false);                   // not the approver
    expect((await decidePlan(db, s.plan.id, { id: "p_office", role: "office", duties: ["approves_commission"] }, "approved")).ok).toBe(true);
    expect((await approvedPlan(db, "p_sales"))?.tiers).toHaveLength(2);
  });
});
