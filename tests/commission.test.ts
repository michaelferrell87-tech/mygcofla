import { describe, it, expect } from "vitest";
import { draftCommission, rentalCommission } from "@/lib/commission";
import { DEFAULT_RULES } from "@/lib/rules";

const r = DEFAULT_RULES.commission;
const base = { make: "Club Car", discountCents: 0, batteryAddOn: false, confirmed: true };

describe("commission", () => {
  it("pays the flat amount under the GP threshold, tax never counted", () => {
    const d = draftCommission({ ...base, saleSubtotalCents: 1200000, costCents: 1000000 }, r);
    expect(d).toMatchObject({ baseCents: 200000, amountCents: 20000, state: "ready" });
  });
  it("waits on funds until the deal is confirmed", () => {
    expect(draftCommission({ ...base, confirmed: false, saleSubtotalCents: 1200000, costCents: 1000000 }, r).state).toBe("waiting_on_funds");
  });
  it("flags a sale over the threshold when no rate is on file", () => {
    const d = draftCommission({ ...base, saleSubtotalCents: 1600000, costCents: 1200000 }, r);
    expect(d.amountCents).toBeNull();
    expect(d.state).toBe("needs_rule");
  });
  it("uses the rate once one is on file", () => {
    const d = draftCommission({ ...base, saleSubtotalCents: 1600000, costCents: 1200000 }, { ...r, overGpPercent: 10 });
    expect(d.amountCents).toBe(40000);
  });
  it("doesn't cut HuntVe commission for a discount", () => {
    const d = draftCommission({ ...base, make: "HuntVe", saleSubtotalCents: 1250000, discountCents: 50000, costCents: 1000000 }, r);
    expect(d.baseCents).toBe(300000);
  });
  it("rentals pay 7% before tax and delivery, except people on the no-rental list", () => {
    expect(rentalCommission(100000, "p1", r)).toBe(7000);
    expect(rentalCommission(100000, "p1", { ...r, noRentalCommission: ["p1"] })).toBe(0);
  });
});
