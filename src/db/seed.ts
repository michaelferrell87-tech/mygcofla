// Demo data for laptops, previews and tests: four stores, a few made-up carts and one made-up sale.
// Nothing here is a real customer or a real serial.

import type { Db } from "./client";
import { stores, people, units, floorplanLines, listings, customers } from "./schema";
import type { FakeLightspeed } from "@/adapters/lightspeed/fake";
import { addDays, todayCentral } from "@/lib/util";

export const DEMO = {
  stores: [
    { id: "westlake", name: "Westlake", lightspeedShopId: "1" },
    { id: "bossier", name: "Bossier", lightspeedShopId: "2" },
    { id: "baton-rouge", name: "Baton Rouge", lightspeedShopId: "3" },
    { id: "new-orleans", name: "New Orleans", lightspeedShopId: "4" },
  ],
  soldSerial: "DEMO-ONW-0001",
};

export async function seedDemo(db: Db) {
  const today = todayCentral();
  await db.insert(stores).values(DEMO.stores).onConflictDoNothing();
  await db.insert(people).values([
    { id: "p_owner", name: "Demo Owner", email: "owner@example.com", role: "owner", storeId: "bossier", lightspeedEmployeeId: "1", canSeeCommission: true },
    { id: "p_sales", name: "Demo Salesperson", email: "sales@example.com", role: "sales", storeId: "bossier", lightspeedEmployeeId: "7" },
    { id: "p_shop", name: "Demo Lot Tech", role: "shop", storeId: "bossier", duties: ["warranty_registrations"] },
    { id: "p_office", name: "Demo Office", email: "office@example.com", role: "office", storeId: "bossier", canSeeCommission: true, duties: ["confirms_payments", "approves_commission"] },
  ]).onConflictDoNothing();
  await db.insert(units).values([
    { id: "unit_demo1", serial: DEMO.soldSerial, storeId: "bossier", make: "Club Car", model: "Onward 4PL Lithium", modelYear: 2027, seats: 4, power: "lithium", color: "Midnight Silver", costCents: 1150000, prepCents: 20000, priceCents: 1499500, photos: ["/demo/cart.svg"] },
    { id: "unit_demo2", serial: "DEMO-HVE-0002", storeId: "bossier", make: "HuntVe", model: "Electra LI Crew", modelYear: 2027, seats: 4, power: "lithium", color: "Camo", costCents: 1320000, prepCents: 20000 },
    { id: "unit_demo3", serial: "DEMO-ONW-0003", storeId: "baton-rouge", make: "Club Car", model: "Onward 2P Lifted", modelYear: 2027, seats: 2, power: "lithium", color: "Black", costCents: 1010000, prepCents: 20000, priceCents: 1349500, battery: "Eco Battery 105Ah" },
  ]).onConflictDoNothing();
  await db.insert(floorplanLines).values([
    { id: "fp_demo1", unitId: "unit_demo1", storeId: "bossier", lender: "DLL", transactionNumber: "DEMO-T1", floorDate: addDays(today, -40), financedCents: 1150000, interestStart: addDays(today, 50), rateNote: "1-month Term SOFR + 4.50%", curtailments: [{ due: addDays(today, 140), amountCents: 115000 }] },
    { id: "fp_demo2", unitId: "unit_demo2", storeId: "bossier", lender: "DLL", transactionNumber: "DEMO-T2", floorDate: addDays(today, -170), financedCents: 1320000, interestStart: addDays(today, -80), curtailments: [{ due: addDays(today, 6), amountCents: 132000 }] },
  ]).onConflictDoNothing();
  await db.insert(listings).values([{ id: "lst_demo1", unitId: "unit_demo1", website: "fake", outsideId: "fake-demo-1", state: "live", sentPriceCents: 1499500 }]).onConflictDoNothing();
  await db.insert(customers).values([{ id: "cus_demo_course", name: "Demo Country Club", kind: "course", lightspeedCustomerId: "900" }]).onConflictDoNothing();
}

// The fake Lightspeed holds the made-up sale for the demo cart: rung up, half paid.
export function demoLightspeed(ls: FakeLightspeed): FakeLightspeed {
  ls.addItem(DEMO.soldSerial, "5001", "Club Car Onward 4PL Lithium").addItem("DEMO-HVE-0002", "5002", "HuntVe Electra LI Crew");
  ls.addSale({
    saleId: "70001", shopId: "2", completed: true, voided: false, completedAt: new Date().toISOString(), employeeId: "7",
    customer: { id: "901", name: "Demo Buyer", email: "buyer@example.com", phone: null },
    subtotalCents: 1499500, discountCents: 0, taxCents: 149950, totalCents: 1649450,
    lines: [{ itemId: "5001", serial: DEMO.soldSerial, description: "Club Car Onward 4PL Lithium", unitPriceCents: 1499500, quantity: 1 }],
    payments: [{ id: "pay-1", amountCents: 500000, type: "Credit Card", at: new Date().toISOString() }],
  });
  return ls;
}
