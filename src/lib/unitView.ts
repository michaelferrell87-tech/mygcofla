// Everything one cart's page shows, loaded in one place.
import { and, eq, desc } from "drizzle-orm";
import type { Db } from "@/db/client";
import { units, stores, deals, dealUnits, payments, deqEntries, commissionLines, listings, warrantyRegistrations, floorplanLines, qrCodes, customers, journal, extendedWarranties } from "@/db/schema";
import { adapters, type Adapters } from "@/adapters";
import { closeSteps, paymentState } from "./status";
import { currentOwner } from "./owner";
import { floorView } from "./floorplan";
import { DEFAULT_RULES } from "./rules";
import { todayCentral } from "./util";

// The website adapter's supports flags say what the close and the Website card can promise.
export async function unitView(db: Db, unitId: string, a: Pick<Adapters, "website"> = adapters()) {
  const [unit] = await db.select().from(units).where(eq(units.id, unitId));
  if (!unit) return null;
  const [store] = await db.select().from(stores).where(eq(stores.id, unit.storeId));
  const [du] = await db.select().from(dealUnits).where(eq(dealUnits.unitId, unitId));
  const [deal] = du ? await db.select().from(deals).where(eq(deals.id, du.dealId)).orderBy(desc(deals.soldAt)) : [];
  const pays = deal ? await db.select().from(payments).where(eq(payments.dealId, deal.id)) : [];
  const pay = deal ? paymentState(deal, pays) : null;
  const [customer] = deal ? await db.select().from(customers).where(eq(customers.id, deal.customerId)) : [];
  const [deq] = deal ? await db.select().from(deqEntries).where(and(eq(deqEntries.dealId, deal.id), eq(deqEntries.unitId, unitId))) : [];
  const [commission] = deal ? await db.select().from(commissionLines).where(eq(commissionLines.dealId, deal.id)) : [];
  const [listing] = await db.select().from(listings).where(eq(listings.unitId, unitId));
  const warranty = await db.select().from(warrantyRegistrations).where(eq(warrantyRegistrations.unitId, unitId));
  const extended = await db.select().from(extendedWarranties).where(eq(extendedWarranties.unitId, unitId));
  const [floor] = await db.select().from(floorplanLines).where(eq(floorplanLines.unitId, unitId));
  const [qr] = await db.select().from(qrCodes).where(eq(qrCodes.unitId, unitId));
  const owner = await currentOwner(db, unitId);
  const outside = await db.select().from(journal).where(eq(journal.subject, `unit:${unitId}`));
  // Outside steps to check by hand: unclear or refused. "Not connected" ones sent nothing, so they aren't here.
  const handChecks = outside.filter((j) => j.state === "uncertain" || j.state === "failed");
  const site = a.website.supports;
  const steps = deal && pay ? closeSteps({
    deq: deq ?? null, commission: commission ?? null, owner, dealCustomerId: deal.customerId, payment: pay.state,
    listing: listing ?? null, warranty, floorplan: floor ?? null, qr: qr?.code ?? null, websiteConnected: site.delist,
  }) : [];
  const floorNow = floor ? floorView({ floorDate: floor.floorDate, interestStart: floor.interestStart, curtailments: floor.curtailments }, todayCentral(), DEFAULT_RULES.floorplanWarnDays) : null;
  return { unit, store, deal, pays, pay, customer, deq, commission, listing, warranty, extended, floor, floorNow, qr, owner, outside, handChecks, site, steps };
}
