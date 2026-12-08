import { describe, it, expect } from "vitest";
import { floorView, canMovePayoff } from "@/lib/floorplan";
import { paymentState, isConfirmed, closeSteps } from "@/lib/status";
import { payWednesday } from "@/lib/util";
import { hookSecretOk, sha256Hex } from "@/adapters/zapier/verify";
import { warrantyPlans } from "@/lib/warranty";
import { parseIntakeRows } from "@/lib/intake";

describe("floor plan", () => {
  it("counts days on floor and flags the next curtailment", () => {
    const v = floorView({ floorDate: "2026-10-01", interestStart: "2026-12-30", curtailments: [{ due: "2026-12-15", amountCents: 1 }] }, "2026-12-08", 14);
    expect(v).toMatchObject({ daysOnFloor: 68, daysUntilInterest: 22, daysToNextCurtailment: 7, warn: true, pastTerm: false });
  });
  it("calls a passed curtailment past term", () => {
    expect(floorView({ floorDate: "2026-01-01", interestStart: null, curtailments: [{ due: "2026-12-01", amountCents: 1 }] }, "2026-12-08", 14).pastTerm).toBe(true);
  });
  it("payoff goes due, sent to bank, cleared, and never skips back from cleared", () => {
    expect(canMovePayoff("none", "due")).toBe(true);
    expect(canMovePayoff("due", "sent_to_bank")).toBe(true);
    expect(canMovePayoff("cleared", "due")).toBe(false);
    expect(canMovePayoff("none", "cleared")).toBe(false);
  });
});

describe("payment state", () => {
  const deal = { saleTotalCents: 1000, financeApproved: false };
  it("reads unpaid, deposit, paid and financed", () => {
    expect(paymentState(deal, []).state).toBe("unpaid");
    expect(paymentState(deal, [{ amountCents: 300, state: "cleared" }]).state).toBe("deposit");
    expect(paymentState(deal, [{ amountCents: 300, state: "pending" }]).state).toBe("unpaid");
    expect(paymentState(deal, [{ amountCents: 1000, state: "cleared" }]).state).toBe("paid");
    expect(paymentState({ ...deal, financeApproved: true }, []).state).toBe("financed");
    expect(isConfirmed("deposit")).toBe(false);
    expect(isConfirmed("financed")).toBe(false);
    expect(isConfirmed("paid")).toBe(true);
  });
  it("a live listing waits while unconfirmed and is a problem after", () => {
    const f = { deq: null, commission: null, owner: null, dealCustomerId: "c", listing: { state: "live", lastError: null }, warranty: [], floorplan: null, qr: null };
    expect(closeSteps({ ...f, payment: "deposit" }).find((s) => s.key === "website")!.state).toBe("waiting");
    expect(closeSteps({ ...f, payment: "paid" }).find((s) => s.key === "website")!.state).toBe("problem");
  });
});

describe("small rules", () => {
  it("commission is paid the next Wednesday", () => {
    expect(payWednesday("2026-12-08")).toBe("2026-12-09");   // Tuesday -> Wednesday
    expect(payWednesday("2026-12-09")).toBe("2026-12-09");
    expect(payWednesday("2026-12-10")).toBe("2026-12-16");
  });
  it("Zapier secret is checked against its hash only", () => {
    expect(hookSecretOk("s3cret", sha256Hex("s3cret"))).toBe(true);
    expect(hookSecretOk("wrong", sha256Hex("s3cret"))).toBe(false);
    expect(hookSecretOk("s3cret", "")).toBe(false);
  });
  it("an Eco Battery pack gets its own 60-day registration", () => {
    const plans = warrantyPlans({ unit: { make: "Club Car", model: "Onward", serial: "X", modelYear: 2027, battery: "Eco Battery 105Ah", color: null }, owner: { name: "A", email: null, phone: null }, saleDate: "2026-12-08", storeName: "Bossier" }, { "Eco Battery": 60 });
    expect(plans.map((p) => [p.make, p.how, p.deadline])).toEqual([["Club Car", "portal", null], ["Eco Battery", "unknown", "2027-02-06"]]);
  });
  it("intake rows catch bad serials, repeats and bad costs", () => {
    const { lines, problems } = parseIntakeRows("serial,make,model,year,color,seats,power,cost\nAB123456,Club Car,Onward,2027,Red,4,lithium,11500\nAB123456,Club Car,Onward,2027,Red,4,lithium,11500\nx1,Club Car,Onward,,,,,1\nCD999999,HuntVe,Crew,,,,,abc");
    expect(lines).toHaveLength(1);
    expect(lines[0]!.costCents).toBe(1150000);
    expect(problems.map((p) => p.row)).toEqual([3, 4, 5]);
  });
});
