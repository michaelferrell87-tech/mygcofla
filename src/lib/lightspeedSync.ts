// Reads from the connected Lightspeed account into MyGCOFLA. Nothing is written to Lightspeed.
//   - Shops: each of the four stores is linked to its Lightspeed shop. A read links a store that has
//     no shop yet by name; an owner picks the rest on the Lightspeed screen from the live shop list,
//     or types the number when Lightspeed won't give the list. A read never changes a store that
//     already has its shop, so an owner's pick stays. Mark sold checks a sale was rung at the cart's
//     store by this shop id. The shop list itself is never stored.
//   - Employees: Lightspeed's list is kept as read; people already in MyGCOFLA are linked by email,
//     and an owner adds anyone else as staff with a role (nobody is let in without that choice).

import { and, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { auditEvents, lsEmployees, people, stores } from "@/db/schema";
import type { LsEmployee, LsShop } from "@/adapters/lightspeed/client";
import { NotConnectedError, RefusedError } from "@/adapters/errors";
import type { LightspeedState } from "./connections";
import type { Actor, Role } from "./auth";
import { newId } from "./util";

export type LightspeedAdmin = { listShops(): Promise<LsShop[]>; listEmployees(): Promise<LsEmployee[]> };

export const STORES = [
  { id: "westlake", name: "Westlake" },
  { id: "bossier", name: "Bossier" },
  { id: "baton-rouge", name: "Baton Rouge" },
  { id: "new-orleans", name: "New Orleans" },
] as const;

// What the screen says when Lightspeed refuses or can't be reached. A refused shop list has a way
// round it (type the numbers); a refused employee list needs the one extra scope Michael approved.
export const SAY = {
  shopsRefused: "Lightspeed won't give MyGCOFLA the shop list under read-only access. Type each store's Lightspeed shop number instead.",
  employeesRefused: "Lightspeed refused the employee list under read-only access. Michael has approved one extra permission for this (employee:admin_employees). Ask Claude to add it; when Claude says it's done, press Connect again, then read the lists again.",
  expired: "The Lightspeed sign-in has expired. Press Connect again.",
  unopenable: "The saved Lightspeed sign-in can't be opened. Press Connect again.",
  noAnswer: "Lightspeed didn't answer just now. Try again in a minute.",
  pickUnlinked: "Pick the shop for each unlinked store in the Stores table below.",
  demo: "Lightspeed isn't set up here (the demo Lightspeed is in use).",
} as const;

export type Trouble = "expired" | "unopenable" | "refused" | "no answer";

// 400 or 401 (after the client's one renewal try): the sign-in is gone. 403: signed in, but read-only
// access doesn't cover this list. NotConnectedError once a connection is saved: it can't be opened
// (TOKEN_KEY changed). Anything else: Lightspeed didn't answer.
export function troubleOf(e: unknown): Trouble {
  if (e instanceof RefusedError && (e.status === 400 || e.status === 401)) return "expired";
  if (e instanceof RefusedError && e.status === 403) return "refused";
  if (e instanceof NotConnectedError) return "unopenable";
  return "no answer";
}

export function troubleText(e: unknown, list: "shops" | "employees"): string {
  const t = troubleOf(e);
  if (t === "refused") return list === "shops" ? SAY.shopsRefused : SAY.employeesRefused;
  return t === "expired" ? SAY.expired : t === "unopenable" ? SAY.unopenable : SAY.noAnswer;
}

export type ShopRead = { shops: LsShop[] } | { error: unknown };

// One live read of the shop list. Never throws, and gives up after waitMs so a page isn't held up:
// the screen says what went wrong instead.
export async function readShopList(ls: Partial<LightspeedAdmin>, waitMs = 10_000): Promise<ShopRead> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (!ls.listShops) throw new Error("This Lightspeed can't list shops.");
    const late = new Promise<never>((_, fail) => { timer = setTimeout(() => fail(new Error("Lightspeed took too long.")), waitMs); });
    return { shops: await Promise.race([ls.listShops(), late]) };
  } catch (error) {
    return { error };
  } finally {
    clearTimeout(timer);
  }
}

export type Screen = "demo" | "client not set" | "token key not set" | "ready" | "connected" | "shops refused" | "expired" | "unopenable" | "no answer";

// Which state the Lightspeed screen is in: the settings first (src/lib/connections.ts), then, once
// connected, what the live shop read said.
export function screenState(state: LightspeedState, read: ShopRead | null): Screen {
  if (state === "not connected") return "ready";
  if (state !== "connected") return state;
  if (!read) return "no answer";
  if ("shops" in read) return "connected";
  const t = troubleOf(read.error);
  return t === "refused" ? "shops refused" : t;
}

export type StoreLink = { id: string; name: string; shopId: string | null };

// The four stores and their shops, in the usual order. A store not in the database yet is unlinked.
export async function storeLinks(db: Db): Promise<StoreLink[]> {
  const rows = await db.select().from(stores);
  return STORES.map((st) => {
    const r = rows.find((x) => x.id === st.id);
    return { id: st.id, name: r?.name ?? st.name, shopId: r?.lightspeedShopId ?? null };
  });
}

// The store rows, locked until the transaction ends, so two owners (or a read and an owner) can't
// link one shop to two stores at once. The four are added first if they aren't there yet.
async function lockedStores(tx: Db) {
  await tx.insert(stores).values(STORES.map((s) => ({ id: s.id, name: s.name }))).onConflictDoNothing();
  return tx.select().from(stores).for("update");
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const shopLabel = (s: { id: string; name: string | null }) => (s.name ? `${s.name} (#${s.id})` : `#${s.id}`);

export async function syncShops(db: Db, ls: Pick<LightspeedAdmin, "listShops">, by: string) {
  const shops = (await ls.listShops()).filter((s) => !s.archived);
  return db.transaction(async (tx) => {
    const rows = await lockedStores(tx);
    const lines: string[] = [];
    for (const st of STORES) {
      const have = rows.find((r) => r.id === st.id)!;
      if (have.lightspeedShopId) { lines.push(`${st.name}: already linked to shop ${have.lightspeedShopId}; left as it was.`); continue; }
      const hits = shops.filter((s) => norm(s.name).includes(norm(st.name)));
      const hit = hits.length === 1 ? hits[0]! : null;
      const holder = hit && rows.find((r) => r.lightspeedShopId === hit.id);
      if (!hit || holder) {
        const why = holder ? `its name matches shop ${hit!.id} (${hit!.name}), which is linked to ${holder.name}`
          : hits.length ? `more than one shop matches (${hits.map((h) => h.name).join(", ")})` : "no Lightspeed shop has this name";
        lines.push(`${st.name}: ${why}; left unlinked.`);
        continue;
      }
      await tx.update(stores).set({ lightspeedShopId: hit.id }).where(eq(stores.id, st.id));
      await tx.insert(auditEvents).values({ actor: by, subject: `store:${st.id}`, action: "lightspeed_shop_set", before: { shopId: null }, after: { shopId: hit.id, shopName: hit.name, how: "name match" } });
      have.lightspeedShopId = hit.id;
      lines.push(`${st.name}: Lightspeed shop ${hit.id} (${hit.name}).`);
    }
    const held = new Set(rows.map((r) => r.lightspeedShopId));
    const other = shops.filter((s) => !held.has(s.id));
    if (other.length) lines.push(`Other shops in the account, not linked to a store: ${other.map((s) => `${s.name} (${s.id})`).join(", ")}.`);
    return lines;
  });
}

// An owner links one store to a shop, or clears it with "Not linked" (shopId ""). The list is read
// again and the shop must be in it and not archived. When Lightspeed won't give the list (403) the
// owner types the number instead: digits only. Either way, a shop another store holds is refused.
export async function linkStoreShop(db: Db, ls: Partial<LightspeedAdmin>, actor: Actor | null, storeId: string, shopId: string): Promise<{ ok: boolean; message: string }> {
  if (actor?.role !== "owner") return { ok: false, message: "Only an owner links a store to its Lightspeed shop." };
  const st = STORES.find((s) => s.id === storeId);
  if (!st) return { ok: false, message: "Pick a store." };
  const raw = shopId.trim();
  const want = /^\d{1,9}$/.test(raw) ? String(Number(raw)) : raw;   // "03" is shop 3
  const now = (await storeLinks(db)).find((s) => s.id === st.id)?.shopId ?? null;
  let pick: ShopChoice | null = null;
  if (want && want === now) pick = { id: want, name: null, how: "picked" };   // the same shop again: nothing to check
  else if (want) {
    if (!ls.listShops) return { ok: false, message: SAY.demo };
    const read = await readShopList(ls);
    if ("shops" in read) {
      const s = read.shops.find((x) => x.id === want);
      if (!s) return { ok: false, message: "That shop isn't in Lightspeed's list. Read the list again." };
      if (s.archived) return { ok: false, message: `Shop ${shopLabel(s)} is archived in Lightspeed. Pick another.` };
      pick = { id: s.id, name: s.name, how: "picked" };
    } else if (troubleOf(read.error) === "refused") {
      if (!/^\d{1,9}$/.test(raw) || want === "0") return { ok: false, message: "Type the shop number in digits only, like 3." };
      pick = { id: want, name: null, how: "typed" };
    } else {
      return { ok: false, message: troubleText(read.error, "shops") };
    }
  }
  return setShop(db, actor, st, pick);
}

type ShopChoice = { id: string; name: string | null; how: "picked" | "typed" };

// Writes the link (or clears it, pick null) with its audit row, unless another store holds the shop.
async function setShop(db: Db, actor: Actor, st: (typeof STORES)[number], pick: ShopChoice | null) {
  return db.transaction(async (tx) => {
    const rows = await lockedStores(tx);
    const from = rows.find((r) => r.id === st.id)!.lightspeedShopId ?? null;
    if ((pick?.id ?? null) === from) return { ok: true, message: pick ? `${st.name} is already linked to shop ${shopLabel(pick)}; nothing changed.` : `${st.name} has no shop linked; nothing changed.` };
    const holder = pick && rows.find((r) => r.id !== st.id && r.lightspeedShopId === pick.id);
    if (pick && holder) return { ok: false, message: `Shop ${shopLabel(pick)} is already linked to ${holder.name}. Unlink it there first.` };
    await tx.update(stores).set({ lightspeedShopId: pick?.id ?? null }).where(eq(stores.id, st.id));
    await tx.insert(auditEvents).values({ actor: actor.id, subject: `store:${st.id}`, action: "lightspeed_shop_set", before: { shopId: from }, after: { shopId: pick?.id ?? null, shopName: pick?.name ?? null, how: pick?.how ?? "picked" } });
    return { ok: true, message: pick ? `${st.name} is now linked to Lightspeed shop ${shopLabel(pick)}.` : `${st.name} is no longer linked to a Lightspeed shop.` };
  });
}

// The "Read shops and employees" button: each list on its own, so one refusal doesn't stop the other.
// Returns what to tell the owner; after a read that left a store unlinked, it ends by saying what to do.
export async function readLists(db: Db, ls: Partial<LightspeedAdmin>, actor: Actor | null): Promise<string> {
  if (actor?.role !== "owner") return "Only an owner reads the lists from Lightspeed.";
  if (!ls.listShops || !ls.listEmployees) return SAY.demo;
  const out: string[] = [];
  let shopsRead = false;
  try { out.push(...(await syncShops(db, ls as LightspeedAdmin, actor.id))); shopsRead = true; }
  catch (e) { out.push(troubleText(e, "shops")); }
  try {
    const r = await syncEmployees(db, ls as LightspeedAdmin);
    out.push(`Employees: ${r.read} read (${r.active} active); ${r.linked} linked to staff by email.`);
  } catch (e) { out.push(troubleText(e, "employees")); }
  if (shopsRead && (await storeLinks(db)).some((s) => !s.shopId)) out.push(SAY.pickUnlinked);
  return [...new Set(out)].join(" ");   // an expired sign-in is said once, not once per list
}

export async function syncEmployees(db: Db, ls: Pick<LightspeedAdmin, "listEmployees">) {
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
