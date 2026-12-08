// One press, Publish: the website listing is built from the unit record (year, make, model, color,
// seats, power, battery, price, photos) and sent through the website adapter. Price changes follow.

import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { listings, units } from "@/db/schema";
import type { Adapters } from "@/adapters";
import type { ListingPayload } from "@/adapters/website/types";
import { runOutside } from "./journal";
import { newId } from "./util";

export function payloadFor(u: typeof units.$inferSelect): ListingPayload {
  return { stockNumber: u.serial, year: u.modelYear, make: u.make, model: u.model, color: u.color, seats: u.seats, power: u.power, battery: u.battery, newOrUsed: u.newOrUsed, priceCents: u.priceCents ?? 0, photos: u.photos, storeId: u.storeId };
}

export function publishBlockers(u: typeof units.$inferSelect): string[] {
  const out: string[] = [];
  if (u.state !== "in_stock") out.push("Only carts in stock go on the website.");
  if (!u.priceCents) out.push("Set a price first.");
  if (!u.photos.length) out.push("Add at least one photo.");
  return out;
}

export async function publishUnit(db: Db, a: Adapters, unitId: string) {
  const [u] = await db.select().from(units).where(eq(units.id, unitId));
  if (!u) return { ok: false as const, message: "No such cart." };
  const blockers = publishBlockers(u);
  if (blockers.length) return { ok: false as const, message: blockers.join(" ") };
  await db.insert(listings).values({ id: newId("lst"), unitId, website: a.website.name }).onConflictDoNothing();
  const [l] = await db.select().from(listings).where(and(eq(listings.unitId, unitId), eq(listings.website, a.website.name)));
  const p = payloadFor(u);
  if (l!.state === "live" && l!.outsideId) {
    const out = await runOutside(db, { key: `${l!.id}:update:${u.version}:${u.priceCents}`, system: "website", action: "update listing", subject: `unit:${unitId}`, request: p }, () => a.website.update(l!.outsideId!, p));
    if (out.state === "done") await db.update(listings).set({ sentPriceCents: u.priceCents, sentPhotos: u.photos, lastSyncAt: new Date(), lastError: null }).where(eq(listings.id, l!.id));
    return { ok: out.state === "done", message: out.error ?? "Listing updated." };
  }
  const out = await runOutside(db, { key: `${l!.id}:publish`, system: "website", action: `publish on ${a.website.name}`, subject: `unit:${unitId}`, request: p },
    () => a.website.publish(p),
    a.website.supports.readBack ? async (r) => (await a.website.isLive(r.outsideId)) === true : undefined);
  if (out.state === "done" && out.result) {
    await db.update(listings).set({ state: "live", outsideId: out.result.outsideId, sentPriceCents: u.priceCents, sentPhotos: u.photos, lastSyncAt: new Date(), lastError: null }).where(eq(listings.id, l!.id));
    return { ok: true as const, message: "On the website." };
  }
  await db.update(listings).set({ lastError: out.error ?? `Publish ${out.state}` }).where(eq(listings.id, l!.id));
  return { ok: false as const, message: out.error ?? `Publish ${out.state}.` };
}
