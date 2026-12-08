// Who is pressing. Office staff sign in with Microsoft 365 (gcofla.com accounts); shop phones use a
// name and PIN and never see money (SSP's roles). One shared admin key never signs everyone in.
//
// OPEN SEAM: Microsoft (Entra) sign-in needs an app registration in the company tenant
// (ENTRA_TENANT_ID / ENTRA_CLIENT_ID / ENTRA_CLIENT_SECRET). Until it exists, AUTH_MODE=dev signs in
// as the demo owner on a laptop or a protected Vercel preview, and production signs in nobody.

import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import type { Db } from "@/db/client";
import { people } from "@/db/schema";

export type Role = "owner" | "manager" | "sales" | "office" | "shop";
export type Actor = { id: string; name: string; role: Role; lightspeedEmployeeId: string | null; canSeeCommission: boolean; storeId: string | null };

export const DEMO_OWNER_ID = "p_owner";

export function devSignInAllowed() {
  return process.env.AUTH_MODE === "dev" && process.env.VERCEL_ENV !== "production";
}

export async function currentActor(db: Db): Promise<Actor | null> {
  if (!devSignInAllowed()) return null;   // Entra sign-in plugs in here
  let as = DEMO_OWNER_ID;
  try { as = (await cookies()).get("dev_as")?.value || DEMO_OWNER_ID; } catch { /* outside a request */ }
  const [p] = await db.select().from(people).where(eq(people.id, as));
  return p && p.active ? toActor(p) : null;
}

export function toActor(p: typeof people.$inferSelect): Actor {
  return { id: p.id, name: p.name, role: p.role, lightspeedEmployeeId: p.lightspeedEmployeeId, canSeeCommission: p.canSeeCommission, storeId: p.storeId };
}

// Shop roles never see prices, cost or commission.
export const seesMoney = (a: Actor | null) => Boolean(a && a.role !== "shop");
export const seesCommission = (a: Actor | null) => Boolean(a && (a.role === "owner" || a.canSeeCommission));
