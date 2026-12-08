// Who is pressing. Decided Dec 8 (Michael): everyone signs in once per device with their gcofla.com
// Microsoft account, then uses a PIN every day (src/lib/session.ts, src/lib/signin.ts). Shop roles
// never see money (SSP's roles). One shared admin key never signs everyone in.
//
// Microsoft sign-in needs an app registration in the company tenant (docs/ENTRA.md). AUTH_MODE=dev
// skips all of it on a laptop or a protected Vercel preview; production never takes dev mode.

import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import type { Db } from "@/db/client";
import { people } from "@/db/schema";
import { readSession, SESSION_COOKIE } from "./session";

export type Role = "owner" | "manager" | "sales" | "office" | "shop";
export type Actor = { id: string; name: string; role: Role; lightspeedEmployeeId: string | null; canSeeCommission: boolean; storeId: string | null; duties: string[] };

export const DEMO_OWNER_ID = "p_owner";

export function devSignInAllowed() {
  return process.env.AUTH_MODE === "dev" && process.env.VERCEL_ENV !== "production";
}

export async function currentActor(db: Db): Promise<Actor | null> {
  let jar: Awaited<ReturnType<typeof cookies>> | null = null;
  try { jar = await cookies(); } catch { return null; }   // outside a request
  const id = devSignInAllowed() ? jar.get("dev_as")?.value || DEMO_OWNER_ID
    : process.env.SESSION_SECRET ? await readSession(jar.get(SESSION_COOKIE)?.value) : null;
  if (!id) return null;
  const [p] = await db.select().from(people).where(eq(people.id, id));
  return p && p.active ? toActor(p) : null;
}

export function toActor(p: typeof people.$inferSelect): Actor {
  return { id: p.id, name: p.name, role: p.role, lightspeedEmployeeId: p.lightspeedEmployeeId, canSeeCommission: p.canSeeCommission, storeId: p.storeId, duties: p.duties ?? [] };
}

// Shop roles never see prices, cost or commission.
export const seesMoney = (a: Actor | null) => Boolean(a && a.role !== "shop");
export const seesCommission = (a: Actor | null) => Boolean(a && (a.role === "owner" || a.canSeeCommission || a.duties.includes("approves_commission")));
