// Reads from the connected Lightspeed account into MyGCOFLA. Nothing is written to Lightspeed.
//   - Shops: the four stores, each matched to its Lightspeed shop by name. Mark sold checks a sale
//     was rung at the cart's store by this shop id.
//   - Employees: Lightspeed's list is kept as read; people already in MyGCOFLA are linked by email,
//     and an owner adds anyone else as staff with a role (nobody is let in without that choice).

import { and, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { auditEvents, lsEmployees, people, stores } from "@/db/schema";
import type { LsEmployee, LsShop } from "@/adapters/lightspeed/client";
import type { Actor, Role } from "./auth";
import { newId } from "./util";

export type LightspeedAdmin = { listShops(): Promise<LsShop[]>; listEmployees(): Promise<LsEmployee[]> };

export const STORES = [
  { id: "westlake", name: "Westlake" },
  { id: "bossier", name: "Bossier" },
  { id: "baton-rouge", name: "Baton Rouge" },
  { id: "new-orleans", name: "New Orleans" },
] as const;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

export async function syncShops(db: Db, ls: LightspeedAdmin, by: string) {
  const shops = (await ls.listShops()).filter((s) => !s.archived);
  const lines: string[] = [];
  const matched = new Set<string>();
  for (const st of STORES) {
    const hits = shops.filter((s) => norm(s.name).includes(norm(st.name)));
    const [have] = await db.select().from(stores).where(eq(stores.id, st.id));
    if (!have) await db.insert(stores).values({ id: st.id, name: st.name });
    const hit = hits.length === 1 ? hits[0]! : null;
    if (!hit) {
      lines.push(`${st.name}: ${hits.length ? `more than one shop matches (${hits.map((h) => h.name).join(", ")})` : "no Lightspeed shop has this name"}; left as it was.`);
      continue;
    }
    matched.add(hit.id);
    if (have?.lightspeedShopId !== hit.id) {
      await db.update(stores).set({ lightspeedShopId: hit.id }).where(eq(stores.id, st.id));
      await db.insert(auditEvents).values({ actor: by, subject: `store:${st.id}`, action: "lightspeed_shop_set", before: { shopId: have?.lightspeedShopId ?? null }, after: { shopId: hit.id } });
    }
    lines.push(`${st.name}: Lightspeed shop ${hit.id} (${hit.name}).`);
  }
  const other = shops.filter((s) => !matched.has(s.id));
  if (other.length) lines.push(`Other shops in the account, not matched to a store: ${other.map((s) => `${s.name} (${s.id})`).join(", ")}.`);
  return lines;
}

export async function syncEmployees(db: Db, ls: LightspeedAdmin) {
  const list = await ls.listEmployees();
  for (const e of list) {
    await db.insert(lsEmployees).values({ ...e, syncedAt: new Date() })
      .onConflictDoUpdate({ target: lsEmployees.id, set: { firstName: e.firstName, lastName: e.lastName, email: e.email, archived: e.archived, syncedAt: new Date() } });
  }
  let linked = 0;
  for (const e of list.filter((x) => x.email && !x.archived)) {
    const r = await db.update(people).set({ lightspeedEmployeeId: e.id })
      .where(and(sql`lower(${people.email}) = ${e.email}`, isNull(people.lightspeedEmployeeId))).returning({ id: people.id });
    linked += r.length;
  }
  return { read: list.length, active: list.filter((x) => !x.archived).length, linked };
}

const ROLES: Role[] = ["owner", "manager", "sales", "office", "shop"];

// An owner adds one Lightspeed employee as staff: MyGCOFLA lets that gcofla.com account sign in with
// the role chosen here. An existing person with that email is linked instead of added twice.
export async function addEmployeeAsStaff(db: Db, actor: Actor | null, p: { employeeId: string; role: string; storeId: string | null; email?: string | null }) {
  if (actor?.role !== "owner") return { ok: false, message: "Only an owner adds staff." };
  if (!ROLES.includes(p.role as Role)) return { ok: false, message: "Pick a role." };
  const [e] = await db.select().from(lsEmployees).where(eq(lsEmployees.id, p.employeeId));
  if (!e) return { ok: false, message: "That employee isn't in the list. Read the list from Lightspeed again." };
  const email = String(p.email || e.email || "").trim().toLowerCase();
  if (!/^[^@\s]+@gcofla\.com$/.test(email)) return { ok: false, message: `${e.firstName} ${e.lastName} needs a gcofla.com email to sign in. Type it in.` };
  if (p.storeId && !STORES.some((s) => s.id === p.storeId)) return { ok: false, message: "Pick a store." };
  const [taken] = await db.select().from(people).where(eq(people.lightspeedEmployeeId, e.id));
  if (taken) return { ok: false, message: `${taken.name} is already linked to this employee.` };
  const [have] = await db.select().from(people).where(sql`lower(${people.email}) = ${email}`);
  if (have) {
    await db.update(people).set({ lightspeedEmployeeId: e.id }).where(eq(people.id, have.id));
    await db.insert(auditEvents).values({ actor: actor.id, subject: `person:${have.id}`, action: "lightspeed_employee_linked", before: { lightspeedEmployeeId: have.lightspeedEmployeeId }, after: { lightspeedEmployeeId: e.id } });
    return { ok: true, message: `${have.name} was already staff; now linked to Lightspeed employee ${e.id}. Role left as ${have.role}.` };
  }
  const name = `${e.firstName} ${e.lastName}`.trim() || email;
  const id = newId("p");
  await db.insert(people).values({ id, name, email, role: p.role as Role, storeId: p.storeId || null, lightspeedEmployeeId: e.id });
  await db.insert(auditEvents).values({ actor: actor.id, subject: `person:${id}`, action: "staff_added_from_lightspeed", after: { name, email, role: p.role, storeId: p.storeId || null, lightspeedEmployeeId: e.id } });
  return { ok: true, message: `${name} added as ${p.role}. They can sign in with Microsoft now.` };
}
