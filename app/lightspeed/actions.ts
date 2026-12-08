"use server";
// The Lightspeed screen's buttons. Owner only; each reads from Lightspeed or changes MyGCOFLA, never
// Lightspeed itself.

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { adapters } from "@/adapters";
import { currentActor } from "@/lib/auth";
import { addEmployeeAsStaff, syncEmployees, syncShops, type LightspeedAdmin } from "@/lib/lightspeedSync";
import { RefusedError } from "@/adapters/errors";

const back = (msg: string) => { revalidatePath("/lightspeed"); redirect(`/lightspeed?msg=${encodeURIComponent(msg)}`); };

export async function readLightspeedAction() {
  const db = await getDb();
  const actor = await currentActor(db);
  if (actor?.role !== "owner") return back("Only an owner reads the lists from Lightspeed.");
  const ls = adapters().lightspeed as unknown as Partial<LightspeedAdmin>;
  if (!ls.listShops || !ls.listEmployees) return back("Lightspeed isn't set up here (the demo Lightspeed is in use).");
  const out: string[] = [];
  try { out.push(...(await syncShops(db, ls as LightspeedAdmin, actor.id))); }
  catch (e) { out.push(`Shops: ${explain(e, "employee:admin_shops")}`); }
  try {
    const r = await syncEmployees(db, ls as LightspeedAdmin);
    out.push(`Employees: ${r.read} read (${r.active} active); ${r.linked} linked to staff by email.`);
  } catch (e) { out.push(`Employees: ${explain(e, "employee:admin_employees")}`); }
  return back(out.join(" "));
}

export async function addStaffAction(form: FormData) {
  const db = await getDb();
  const r = await addEmployeeAsStaff(db, await currentActor(db), {
    employeeId: String(form.get("employeeId") ?? ""), role: String(form.get("role") ?? ""),
    storeId: String(form.get("storeId") ?? "") || null, email: String(form.get("email") ?? "") || null,
  });
  return back(r.message);
}

// A 403 means the sign-in's scopes don't cover that list: say which scope to add (docs/LIGHTSPEED.md).
function explain(e: unknown, scope: string) {
  if (e instanceof RefusedError && e.status === 403) return `Lightspeed refused (403). The read-only sign-in may not cover this list; adding ${scope} to LIGHTSPEED_SCOPE in Vercel and connecting again would. Ask Michael first: that scope also allows edits.`;
  return e instanceof Error ? e.message : String(e);
}
