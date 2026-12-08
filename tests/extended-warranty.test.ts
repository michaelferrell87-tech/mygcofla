import { describe, it, expect } from "vitest";
import { addExtendedWarranty, addMonths, moveNotice, noticeFor } from "@/lib/extendedWarranty";
import { exceptions } from "@/lib/exceptions";
import { addDays, todayCentral } from "@/lib/util";
import { world } from "./helpers";

const base = { unitId: "unit_demo2", provider: "Golf Shield", policyNumber: "GS-1001", startDate: "2026-12-08", by: "p_owner" };

describe("Extended warranties", () => {
  it("fills the end date from the term, keeps the serial and refuses bad input", async () => {
    const { db } = await world();
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    const r = await addExtendedWarranty(db, { ...base, termMonths: 36 });
    expect(r.ok && r.warranty.endDate).toBe("2029-12-08");
    expect(r.ok && r.warranty.serial.length).toBeGreaterThan(0);
    expect((await addExtendedWarranty(db, { ...base, termMonths: 36 })).ok).toBe(false);        // same policy twice
    expect((await addExtendedWarranty(db, { ...base, policyNumber: "" , termMonths: 12 })).ok).toBe(false);
    expect((await addExtendedWarranty(db, { ...base, policyNumber: "GS-2", endDate: "2026-01-01" })).ok).toBe(false);
    expect((await addExtendedWarranty(db, { ...base, policyNumber: "GS-3" })).ok).toBe(false);  // no end and no term
  });

  it("puts the policy number and dates in the notice, and nothing moves past draft without a manager", async () => {
    const { db } = await world();
    const r = await addExtendedWarranty(db, { ...base, coverage: "Powertrain and battery", endDate: "2029-12-07" });
    if (!r.ok) throw new Error(r.message);
    const n = await noticeFor(db, r.warranty.id);
    expect(n?.body).toContain("GS-1001");
    expect(n?.body).toContain("December 7, 2029");
    expect(n?.body).toContain("Powertrain and battery");
    expect((await moveNotice(db, r.warranty.id, "sent", { id: "x", role: "office" })).ok).toBe(false);   // not approved
    expect((await moveNotice(db, r.warranty.id, "approved", { id: "x", role: "office" })).ok).toBe(false); // office can't approve
    expect((await moveNotice(db, r.warranty.id, "approved", { id: "m", role: "manager" })).ok).toBe(true);
    expect((await moveNotice(db, r.warranty.id, "sent", { id: "x", role: "shop" })).ok).toBe(false);
    expect((await moveNotice(db, r.warranty.id, "sent", { id: "x", role: "office" })).ok).toBe(true);
  });

  it("lists an unsent notice and a policy ending within 30 days", async () => {
    const { db } = await world();
    const r = await addExtendedWarranty(db, { ...base, startDate: "2024-01-01", endDate: addDays(todayCentral(), 10) });
    expect(r.ok).toBe(true);
    const kinds = (await exceptions(db)).map((e) => e.kind);
    expect(kinds).toContain("ext_warranty_notice");
    expect(kinds).toContain("ext_warranty_ending");
  });
});
