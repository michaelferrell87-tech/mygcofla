import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { customers, qrCodes, stores, units, warrantyRegistrations, extendedWarranties } from "@/db/schema";
import { currentOwner, ownerTokenMatches } from "@/lib/owner";

// What anyone sees when they scan a cart's sticker: the cart and how to get help. No prices, no
// owner. The owner's own link (?t=...) adds their name, warranty status and extended warranty policies, nothing more.
export const metadata = { robots: { index: false } };

export default async function QrPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ t?: string }> }) {
  const { code } = await params;
  const { t } = await searchParams;
  const db = await getDb();
  const [qr] = await db.select().from(qrCodes).where(eq(qrCodes.code, code.toUpperCase()));
  if (!qr) notFound();
  const [u] = await db.select().from(units).where(eq(units.id, qr.unitId));
  if (!u) notFound();
  const [store] = await db.select().from(stores).where(eq(stores.id, u.storeId));
  const owner = await currentOwner(db, u.id);
  const isOwner = Boolean(owner && ownerTokenMatches(t, owner.ownerToken));
  const [cust] = isOwner && owner ? await db.select().from(customers).where(eq(customers.id, owner.toCustomerId)) : [];
  const warranty = isOwner ? await db.select().from(warrantyRegistrations).where(eq(warrantyRegistrations.unitId, u.id)) : [];
  const extended = isOwner ? await db.select().from(extendedWarranties).where(eq(extendedWarranties.unitId, u.id)) : [];
  return (
    <div className="card">
      <h1>{u.modelYear ?? ""} {u.make} {u.model}</h1>
      <p>Serial ending {u.serial.slice(-4)}{u.color ? `, ${u.color}` : ""}{u.seats ? `, ${u.seats} seats` : ""}</p>
      {isOwner && cust && <p>Registered to <b>{cust.name}</b>.</p>}
      {isOwner && warranty.map((w) => <p key={w.id}>{w.make} warranty: {w.registeredAt ? "registered" : "registration in progress"}</p>)}
      {isOwner && extended.map((w) => <p key={w.id}>Extended warranty: {w.provider}, policy {w.policyNumber}, {w.startDate} to {w.endDate}</p>)}
      <h2>Service and help</h2>
      <p>Golf Cars of Louisiana{store ? `, ${store.name}` : ""}{store?.phone ? `: ${store.phone}` : ""}</p>
    </div>
  );
}
