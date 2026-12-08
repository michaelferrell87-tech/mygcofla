// The Lightspeed screen: linking each store to its shop (picked, typed, cleared), a re-read that keeps
// an owner's pick, what the screen says when Lightspeed refuses or can't be reached, and the checklist.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { memoryDb, type Db } from "@/db/client";
import { seedDemo } from "@/db/seed";
import { auditEvents, lightspeedConnection, stores } from "@/db/schema";
import { NotConnectedError, RefusedError } from "@/adapters/errors";
import { LightspeedClient, type LsShop } from "@/adapters/lightspeed/client";
import { DbTokens, type TokenRequest } from "@/adapters/lightspeed/tokens";
import { seal } from "@/lib/sealed";
import { linkStoreShop, readLists, readShopList, SAY, screenState, storeLinks, syncShops, troubleText, type LightspeedAdmin } from "@/lib/lightspeedSync";
import { checklist, type Step } from "../app/lightspeed/Checklist";
import { owner, shop } from "./helpers";

const SHOPS: LsShop[] = [
  { id: "11", name: "GCOFLA - Westlake", archived: false }, { id: "12", name: "Bossier City", archived: false },
  { id: "13", name: "Baton Rouge", archived: false }, { id: "14", name: "New Orleans", archived: false },
  { id: "15", name: "Warehouse", archived: false }, { id: "16", name: "Old Lake Charles", archived: true },
];
const refused = (status: number) => new RefusedError("lightspeed", `Lightspeed answered ${status}`, status);
const fail = (e: unknown) => async (): Promise<never> => { throw e; };
// A fake Lightspeed admin, as tests/lightspeed-connect.test.ts passes one; over swaps either list.
const admin = (over: Partial<LightspeedAdmin> = {}): LightspeedAdmin => ({
  listShops: async () => SHOPS,
  listEmployees: async () => [{ id: "40", firstName: "Pat", lastName: "Seller", email: "pat@gcofla.com", archived: false }],
  ...over,
});
const shopOf = async (db: Db, id: string) => (await db.select().from(stores).where(eq(stores.id, id)))[0]?.lightspeedShopId ?? null;
const audits = (db: Db, id: string) => db.select().from(auditEvents).where(eq(auditEvents.subject, `store:${id}`));

let db: Db;
beforeEach(async () => { db = await memoryDb(); await seedDemo(db); await db.update(stores).set({ lightspeedShopId: null }); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("an owner links a store to its shop", () => {
  it("is for owners only", async () => {
    expect(await linkStoreShop(db, admin(), shop, "westlake", "11")).toMatchObject({ ok: false });
    expect(await linkStoreShop(db, admin(), null, "westlake", "11")).toMatchObject({ ok: false });
    expect(await shopOf(db, "westlake")).toBeNull();
    expect(await audits(db, "westlake")).toHaveLength(0);
  });

  it("refuses a shop not in Lightspeed's list, an archived one, one another store holds, and a made-up store", async () => {
    expect(await linkStoreShop(db, admin(), owner, "westlake", "99")).toEqual({ ok: false, message: "That shop isn't in Lightspeed's list. Read the list again." });
    expect(await linkStoreShop(db, admin(), owner, "westlake", "16")).toMatchObject({ ok: false, message: expect.stringMatching(/archived/) });
    expect((await linkStoreShop(db, admin(), owner, "bossier", "12")).ok).toBe(true);
    expect(await linkStoreShop(db, admin(), owner, "westlake", "12")).toEqual({ ok: false, message: "Shop Bossier City (#12) is already linked to Bossier. Unlink it there first." });
    expect(await linkStoreShop(db, admin(), owner, "lafayette", "11")).toEqual({ ok: false, message: "Pick a store." });
    expect(await shopOf(db, "westlake")).toBeNull();
    expect(await audits(db, "westlake")).toHaveLength(0);
  });

  it("keeps an audit row with who, before, after and how; saving the same shop again changes nothing", async () => {
    expect(await linkStoreShop(db, admin(), owner, "westlake", "11")).toEqual({ ok: true, message: "Westlake is now linked to Lightspeed shop GCOFLA - Westlake (#11)." });
    expect(await shopOf(db, "westlake")).toBe("11");
    expect(await audits(db, "westlake")).toMatchObject([{ actor: owner.id, action: "lightspeed_shop_set", before: { shopId: null }, after: { shopId: "11", shopName: "GCOFLA - Westlake", how: "picked" } }]);
    expect(await linkStoreShop(db, admin({ listShops: fail(refused(401)) }), owner, "westlake", "11")).toMatchObject({ ok: true, message: expect.stringMatching(/nothing changed/) });
    expect(await audits(db, "westlake")).toHaveLength(1);
  });

  it("'Not linked' clears the link, and doesn't need Lightspeed to answer", async () => {
    await linkStoreShop(db, admin(), owner, "westlake", "11");
    expect(await linkStoreShop(db, admin({ listShops: fail(refused(401)) }), owner, "westlake", "")).toEqual({ ok: true, message: "Westlake is no longer linked to a Lightspeed shop." });
    expect(await shopOf(db, "westlake")).toBeNull();
    expect((await audits(db, "westlake")).at(-1)).toMatchObject({ before: { shopId: "11" }, after: { shopId: null, shopName: null, how: "picked" } });
    expect(await linkStoreShop(db, admin(), owner, "westlake", "")).toMatchObject({ ok: true, message: expect.stringMatching(/nothing changed/) });
  });

  it("when Lightspeed won't give the shop list (403), takes a typed number: digits only, and not one another store holds", async () => {
    const ls = admin({ listShops: fail(refused(403)) });
    for (const bad of ["3a", "-3", "3.0", "#3", "0"]) {
      expect(await linkStoreShop(db, ls, owner, "westlake", bad)).toEqual({ ok: false, message: "Type the shop number in digits only, like 3." });
    }
    expect(await linkStoreShop(db, ls, owner, "westlake", " 03 ")).toEqual({ ok: true, message: "Westlake is now linked to Lightspeed shop #3." });
    expect(await shopOf(db, "westlake")).toBe("3");
    expect((await audits(db, "westlake")).at(-1)).toMatchObject({ before: { shopId: null }, after: { shopId: "3", shopName: null, how: "typed" } });
    expect(await linkStoreShop(db, ls, owner, "bossier", "3")).toEqual({ ok: false, message: "Shop #3 is already linked to Westlake. Unlink it there first." });
    expect(await shopOf(db, "bossier")).toBeNull();
  });

  it("when Lightspeed can't be read otherwise, nothing changes and the owner is told why", async () => {
    expect(await linkStoreShop(db, admin({ listShops: fail(refused(401)) }), owner, "westlake", "11")).toEqual({ ok: false, message: SAY.expired });
    expect(await linkStoreShop(db, admin({ listShops: fail(new NotConnectedError("lightspeed", "can't open")) }), owner, "westlake", "11")).toEqual({ ok: false, message: SAY.unopenable });
    expect(await linkStoreShop(db, admin({ listShops: fail(new TypeError("fetch failed")) }), owner, "westlake", "11")).toEqual({ ok: false, message: SAY.noAnswer });
    expect(await linkStoreShop(db, {}, owner, "westlake", "11")).toEqual({ ok: false, message: SAY.demo });
    expect(await shopOf(db, "westlake")).toBeNull();
  });
});

describe("reading the lists again", () => {
  it("leaves a store that has its shop alone and still fills an empty one by name", async () => {
    await linkStoreShop(db, admin(), owner, "westlake", "15");   // the owner's pick, though the name says 11
    const lines = await syncShops(db, admin(), owner.id);
    expect(lines).toContain("Westlake: already linked to shop 15; left as it was.");
    expect([await shopOf(db, "westlake"), await shopOf(db, "bossier"), await shopOf(db, "new-orleans")]).toEqual(["15", "12", "14"]);
    expect(await audits(db, "bossier")).toMatchObject([{ before: { shopId: null }, after: { shopId: "12", shopName: "Bossier City", how: "name match" } }]);
    expect(await audits(db, "westlake")).toHaveLength(1);
    expect(lines.at(-1)).toBe("Other shops in the account, not linked to a store: GCOFLA - Westlake (11).");
  });

  it("doesn't link by name a shop another store already holds", async () => {
    await linkStoreShop(db, admin(), owner, "bossier", "14");
    const lines = await syncShops(db, admin(), owner.id);
    expect(lines).toContain("New Orleans: its name matches shop 14 (New Orleans), which is linked to Bossier; left unlinked.");
    expect(await shopOf(db, "new-orleans")).toBeNull();
  });

  it("says the shop 403 and the employee 403 differently; only the employee one asks for a permission", async () => {
    expect(troubleText(refused(403), "shops")).toBe(SAY.shopsRefused);
    expect(troubleText(refused(403), "employees")).toBe(SAY.employeesRefused);
    expect(SAY.shopsRefused).not.toMatch(/employee:|scope|permission/i);
    expect(SAY.employeesRefused).toMatch(/employee:admin_employees/);
    const shops403 = await readLists(db, admin({ listShops: fail(refused(403)) }), owner);
    expect(shops403).toBe(`${SAY.shopsRefused} Employees: 1 read (1 active); 0 linked to staff by email.`);
    const employees403 = await readLists(db, admin({ listEmployees: fail(refused(403)) }), owner);
    expect(employees403).toContain(SAY.employeesRefused);
    expect(employees403).not.toContain(SAY.shopsRefused);
  });

  it("after a read that left a store unlinked, the message ends by saying to pick it; an expired sign-in is said once", async () => {
    const msg = await readLists(db, admin({ listShops: async () => SHOPS.filter((s) => s.id !== "14") }), owner);
    expect(msg).toContain("New Orleans: no Lightspeed shop has this name; left unlinked.");
    expect(msg.endsWith(SAY.pickUnlinked)).toBe(true);
    expect(await readLists(db, admin({ listShops: fail(refused(401)), listEmployees: fail(refused(401)) }), owner)).toBe(SAY.expired);
    expect(await readLists(db, admin(), shop)).toMatch(/Only an owner/);
  });
});

describe("which state the screen is in", () => {
  it("before connecting, the settings decide", () => {
    expect(screenState("demo", null)).toBe("demo");
    expect(screenState("client not set", null)).toBe("client not set");
    expect(screenState("token key not set", null)).toBe("token key not set");
    expect(screenState("not connected", null)).toBe("ready");
  });

  it("once connected, the live shop read decides: 401 expired, 403 type the numbers, can't open, no answer", async () => {
    const from = async (e: unknown) => screenState("connected", await readShopList(admin({ listShops: fail(e) })));
    expect(screenState("connected", await readShopList(admin()))).toBe("connected");
    expect(await from(refused(401))).toBe("expired");
    expect(await from(refused(400))).toBe("expired");
    expect(await from(refused(403))).toBe("shops refused");
    expect(await from(new NotConnectedError("lightspeed", "can't open"))).toBe("unopenable");
    expect(await from(refused(500))).toBe("no answer");
    expect(await from(new TypeError("fetch failed"))).toBe("no answer");
    expect(screenState("connected", await readShopList({ listShops: () => new Promise<never>(() => {}) }, 20))).toBe("no answer");
  });

  it("the real Lightspeed client's answers land on the same states", async () => {
    vi.stubEnv("TOKEN_KEY", "k".repeat(40));
    await db.insert(lightspeedConnection).values({ accountId: "77", accountName: "Golf Cars", refreshToken: seal("R0"), accessToken: seal("A0"), expiresAt: new Date(Date.now() + 3600_000) });
    const noRenewal: TokenRequest = async () => { throw refused(401); };
    const client = (status: number) => new LightspeedClient(new DbTokens(async () => db, noRenewal), (async () => new Response("{}", { status })) as unknown as typeof fetch);
    expect(screenState("connected", await readShopList(client(403)))).toBe("shops refused");
    expect(screenState("connected", await readShopList(client(401)))).toBe("expired");   // after the renewal is refused
    await db.update(lightspeedConnection).set({ refreshToken: seal("R0", { TOKEN_KEY: "x".repeat(40) }) });   // TOKEN_KEY changed since
    expect(screenState("connected", await readShopList(client(200)))).toBe("unopenable");
  }, 20_000);
});

describe("the checklist", () => {
  const account = { name: "Golf Cars of Louisiana", connectedAt: new Date("2026-12-08T15:00:00Z") };
  const four = (...ids: string[]) => ["Westlake", "Bossier", "Baton Rouge", "New Orleans"].map((name, i) => ({ name, shopId: ids[i] ?? null }));
  const read = { screen: "connected" as const, account, readAt: new Date("2026-12-09T03:00:00Z"), notAdded: 2 };
  const tones = (s: Step[]) => s.map((x) => x.tone);

  it("with no store linked (or none in the database yet), linking is the step to do now", async () => {
    const s = checklist({ ...read, stores: await storeLinks(await memoryDb()) });
    expect(tones(s)).toEqual(["done", "done", "now", "later"]);
    expect(s[0]!.detail).toMatch(/^Connected to Golf Cars of Louisiana on Dec 8, 2026, 9:00\sAM$/);
    expect(s[1]!.detail).toMatch(/^Read Dec 8, 2026, 9:00\sPM$/);   // 3 AM UTC is still Dec 8 in Central time
    expect(s[2]!.detail).toBe("None of the four linked yet");
  });

  it("with some linked, it names the stores still waiting", () => {
    expect(checklist({ ...read, stores: four("11", "12", "13") })[2]).toEqual({ label: "Link the four stores", detail: "3 of 4 linked; New Orleans still needs its shop", tone: "now" });
    expect(checklist({ ...read, stores: four("11", "12") })[2]!.detail).toBe("2 of 4 linked; Baton Rouge and New Orleans still need their shops");
    expect(checklist({ ...read, stores: four("11") })[2]!.detail).toBe("1 of 4 linked; Bossier, Baton Rouge and New Orleans still need their shops");
  });

  it("with all four linked, adding staff stays muted: it never blocks", () => {
    const all = four("11", "12", "13", "14");
    const s = checklist({ ...read, stores: all });
    expect(tones(s)).toEqual(["done", "done", "done", "later"]);
    expect(s.map((x) => x.detail).slice(2)).toEqual(["All four linked", "2 employees not added yet"]);
    expect(checklist({ ...read, notAdded: 1, stores: all })[3]!.detail).toBe("1 employee not added yet");
    expect(checklist({ ...read, notAdded: 0, stores: all })[3]!.tone).toBe("done");
  });

  it("before connecting only the first step is amber, and a sign-in that stopped working is back to do", () => {
    const s = checklist({ screen: "ready", account: null, readAt: null, notAdded: null, stores: four() });
    expect(tones(s)).toEqual(["now", "later", "later", "later"]);
    expect(s.map((x) => x.detail)).toEqual(["Not connected yet", "Not read yet", "None of the four linked yet", "After the lists are read"]);
    expect(checklist({ ...read, screen: "expired", stores: four("11", "12", "13", "14") })[0]).toMatchObject({ tone: "now", detail: "The sign-in has expired; press Connect again" });
    expect(checklist({ ...read, screen: "unopenable", stores: four() })[0]!.detail).toMatch(/can't be opened/);
    expect(checklist({ ...read, screen: "client not set", account: null, stores: four() })[0]!.detail).toBe("Waiting for the setup in Vercel");
    expect(checklist({ ...read, screen: "shops refused", stores: four() })[0]!.tone).toBe("done");
  });
});
