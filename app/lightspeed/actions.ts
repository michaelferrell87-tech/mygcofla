"use server";
// The Lightspeed screen's buttons. Owner only; each reads from Lightspeed or changes MyGCOFLA, never
// Lightspeed itself.

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { adapters } from "@/adapters";
import { currentActor } from "@/lib/auth";
import { connectionStatus } from "@/lib/lightspeedConnect";
import { addEmployeeAsStaff, linkStoreShop, readLists, type LightspeedAdmin } from "@/lib/lightspeedSync";

const back = (msg: string) => { revalidatePath("/lightspeed"); redirect(`/lightspeed?msg=${encodeURIComponent(msg)}`); };
const admin = () => adapters().lightspeed as unknown as Partial<LightspeedAdmin>;

export async function readLightspeedAction() {
  const db = await getDb();
  const actor = await currentActor(db);
  if (actor?.role !== "owner") return back("Only an owner reads the lists from Lightspeed.");
  if (!(await connectionStatus(db))) return back("Connect Lightspeed first.");
  return back(await readLists(db, admin(), actor));
}

// One store's shop from the Stores table: picked from the live list, typed when Lightspeed won't give
// the list, or "Not linked" (empty) to clear it.
export async function setStoreShopAction(form: FormData) {
  const db = await getDb();
  const actor = await currentActor(db);
  if (actor?.role !== "owner") return back("Only an owner links a store to its Lightspeed shop.");
  const shopId = String(form.get("shopId") ?? "");
  if (shopId.trim() && !(await connectionStatus(db))) return back("Connect Lightspeed first.");
  const r = await linkStoreShop(db, admin(), actor, String(form.get("storeId") ?? ""), shopId);
  return back(r.message);
}

export async function addStaffAction(form: FormData) {
  const db = await getDb();
  const r = await addEmployeeAsStaff(db, await currentActor(db), {
    employeeId: String(form.get("employeeId") ?? ""), role: String(form.get("role") ?? ""),
    storeId: String(form.get("storeId") ?? "") || null, email: String(form.get("email") ?? "") || null,
  });
  return back(r.message);
}
