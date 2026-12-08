import { describe, it, expect } from "vitest";
import { hookSecretOk, sha256Hex } from "@/adapters/zapier/verify";
import { parseIntakeRows } from "@/lib/intake";
import { ensureQr, transferOwner, currentOwner } from "@/lib/owner";
import { canMovePayoff } from "@/lib/floorplan";
import { payWednesday } from "@/lib/util";
import { world } from "./helpers";

describe("Zapier secret", () => {
  it("takes only the secret whose hash is stored", () => {
    const stored = sha256Hex("right-secret");
    expect(hookSecretOk("right-secret", stored)).toBe(true);
    expect(hookSecretOk("wrong", stored)).toBe(false);
    expect(hookSecretOk(null, stored)).toBe(false);
    expect(hookSecretOk("right-secret", "")).toBe(false);   // no hash set: nothing gets in
  });
});

describe("Intake rows", () => {
  it("reads pasted lines, skips a header and flags a bad cost", () => {
    const r = parseIntakeRows("serial,make,model,year,color,seats,power,cost\nCC2412-0001,Club Car,Onward,2025,Black,4,lithium,$11,500.00\nCC2412-0002,Club Car,Onward,2025,Red,4,lithium,abc");
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]?.costCents).toBe(1150000);
    expect(r.problems[0]?.serial).toBe("CC2412-0002");
    expect(parseIntakeRows("CC2412-0003\tClub Car\tOnward\t2025\tBlue\t4\tlithium\t11500").lines[0]?.costCents).toBe(1150000);
  });
});

describe("Owner chain", () => {
  it("keeps one QR per cart and one current owner, and a repeat transfer for the same deal changes nothing", async () => {
    const { db } = await world();
    const a = await ensureQr(db, "unit_demo2");
    expect(await ensureQr(db, "unit_demo2")).toBe(a);
    const first = await transferOwner(db, "unit_demo2", "cus_demo_course", "deal_x");
    const again = await transferOwner(db, "unit_demo2", "cus_demo_course", "deal_x");
    expect(again.id).toBe(first.id);
    expect((await currentOwner(db, "unit_demo2"))?.ownerToken).toBe(first.ownerToken);
  });
});

describe("Small rules", () => {
  it("moves a payoff only forward, or back to due if the bank bounced it", () => {
    expect(canMovePayoff("due", "sent_to_bank")).toBe(true);
    expect(canMovePayoff("cleared", "due")).toBe(false);
    expect(canMovePayoff("sent_to_bank", "due")).toBe(true);
  });
  it("pays commission on the next Wednesday", () => {
    expect(payWednesday("2026-12-08")).toBe("2026-12-09");   // a Tuesday
    expect(payWednesday("2026-12-09")).toBe("2026-12-09");
  });
});

describe("Floor plan entry", () => {
  it("takes DLL, VGM or Kawasaki and nothing else", async () => {
    const { addFloorplanLine, LENDERS } = await import("@/lib/floorplan");
    const { db } = await world();
    expect([...LENDERS]).toEqual(["DLL", "VGM", "Kawasaki"]);
    expect((await addFloorplanLine(db, { unitId: "unit_demo3", lender: "Kawasaki", floorDate: "2026-12-01", financedCents: 1010000, by: "p_owner" })).ok).toBe(true);
    expect((await addFloorplanLine(db, { unitId: "unit_demo3", lender: "DLL via VGM", floorDate: "2026-12-01", financedCents: 1, by: "p_owner" })).ok).toBe(false);
  });
});

describe("Staff list", () => {
  it("gives Alexis payments and commission approval, Jordon warranty, and keeps emails lower case", async () => {
    const { STAFF } = await import("../config/staff");
    const alexis = STAFF.find((s) => s.email === "alexis@gcofla.com");
    expect(alexis?.duties).toEqual(["confirms_payments", "approves_commission"]);
    expect(STAFF.find((s) => s.name.startsWith("Jordon"))?.duties).toEqual(["warranty_registrations"]);
    for (const s of STAFF) if (s.email) expect(s.email).toBe(s.email.toLowerCase());
  });
});
