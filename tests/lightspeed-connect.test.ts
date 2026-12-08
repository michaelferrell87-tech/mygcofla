// Connect Lightspeed: sealed tokens, renewals that can't overwrite each other, the connect handshake,
// and reading shops and employees into stores and staff.
import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { memoryDb, type Db } from "@/db/client";
import { seedDemo } from "@/db/seed";
import { auditEvents, lightspeedConnection, lsEmployees, oauthStates, people, stores } from "@/db/schema";
import { isSealed, seal, unseal } from "@/lib/sealed";
import { DbTokens, type TokenRequest } from "@/adapters/lightspeed/tokens";
import { NotConnectedError, RefusedError } from "@/adapters/errors";
import { beginConnect, finishConnect } from "@/lib/lightspeedConnect";
import { addEmployeeAsStaff, syncEmployees, syncShops, type LightspeedAdmin } from "@/lib/lightspeedSync";
import { owner, shop } from "./helpers";

const KEY = "k".repeat(40);
process.env.TOKEN_KEY = KEY;

async function connected(db: Db, refresh = "R0", access: string | null = null, expiresAt: Date | null = null) {
  await db.insert(lightspeedConnection).values({ accountId: "77", accountName: "Golf Cars", refreshToken: seal(refresh), accessToken: access ? seal(access) : null, expiresAt });
}

describe("sealed tokens", () => {
  it("round-trips, is deterministic, and never stores a token in the clear", () => {
    const s = seal("abc");
    expect(isSealed(s)).toBe(true);
    expect(s).not.toContain("abc");
    expect(seal("abc")).toBe(s);
    expect(unseal(s)).toBe("abc");
    expect(() => seal("abc", { TOKEN_KEY: "" })).toThrow(/TOKEN_KEY/);
    expect(() => unseal(s, { TOKEN_KEY: "x".repeat(40) })).toThrow(/changed/);
  });
});

describe("token renewal", () => {
  let db: Db;
  beforeEach(async () => { db = await memoryDb(); });

  it("says not connected until an owner connects", async () => {
    const t = new DbTokens(async () => db, async () => { throw new Error("not called"); });
    await expect(t.access()).rejects.toBeInstanceOf(NotConnectedError);
  });

  it("uses a stored token that is still good, and renews one that ran out", async () => {
    await connected(db, "R0", "A0", new Date(Date.now() + 3600_000));
    const calls: Record<string, string>[] = [];
    const req: TokenRequest = async (b) => { calls.push(b); return { access_token: "A1", refresh_token: "R1", expires_in: 3600 }; };
    const t = new DbTokens(async () => db, req);
    expect((await t.access()).token).toBe("A0");
    expect(calls).toHaveLength(0);
    expect((await t.access("A0")).token).toBe("A1");   // A0 was just refused by Lightspeed
    expect(calls[0]).toMatchObject({ grant_type: "refresh_token", refresh_token: "R0" });
    const [row] = await db.select().from(lightspeedConnection);
    expect(unseal(row!.refreshToken)).toBe("R1");
    expect(unseal(row!.accessToken!)).toBe("A1");
  });

  it("two servers renewing at once: the first write wins and both end up on its token", async () => {
    await connected(db, "R0");
    let n = 0;
    const req: TokenRequest = async () => { n++; const i = n; await new Promise((r) => setTimeout(r, 5 * i)); return { access_token: `A${i}`, refresh_token: `R${i}`, expires_in: 3600 }; };
    const a = new DbTokens(async () => db, req), b = new DbTokens(async () => db, req);
    const [ra, rb] = await Promise.all([a.access(), b.access()]);
    const [row] = await db.select().from(lightspeedConnection);
    expect(unseal(row!.refreshToken)).toBe("R1");
    expect(ra.token).toBe("A1");
    expect(rb.token).toBe("A1");
  });

  it("asks for a reconnect when Lightspeed refuses the refresh token and nobody renewed it", async () => {
    await connected(db, "R0");
    const t = new DbTokens(async () => db, async () => { throw new RefusedError("lightspeed", "no", 400); });
    await expect(t.access()).rejects.toThrow(/connects Lightspeed again/);
  }, 10_000);
});

describe("connect handshake", () => {
  let db: Db;
  beforeEach(async () => {
    db = await memoryDb();
    await seedDemo(db);
    process.env.LIGHTSPEED_CLIENT_ID = "cid";
    process.env.LIGHTSPEED_CLIENT_SECRET = "csecret";
    delete process.env.LIGHTSPEED_ACCOUNT_ID;
  });
  const account = (id: string, name: string) => (async () => new Response(JSON.stringify({ Account: { accountID: id, name } }), { status: 200 })) as unknown as typeof fetch;
  const tokens: TokenRequest = async (b) => { expect(b.grant_type).toBe("authorization_code"); return { access_token: "A0", refresh_token: "R0", expires_in: 3600, scope: "employee:register_read" }; };

  it("only an owner starts it, and the start asks for read-only access with PKCE", async () => {
    expect((await beginConnect(db, shop)).ok).toBe(false);
    const r = await beginConnect(db, owner);
    expect(r.ok).toBe(true);
    const url = new URL((r as { url: string }).url);
    expect(url.searchParams.get("scope")).toBe("employee:register_read employee:inventory_read employee:customers_read");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(await db.select().from(oauthStates)).toHaveLength(1);
  });

  it("stores the sealed sign-in once, and the same press can't be used twice", async () => {
    const r = await beginConnect(db, owner);
    const state = new URL((r as { url: string }).url).searchParams.get("state");
    const done = await finishConnect(db, { code: "c1", state }, { tokenRequest: tokens, fetchFn: account("77", "Golf Cars of Louisiana") });
    expect(done).toMatchObject({ ok: true });
    const [row] = await db.select().from(lightspeedConnection);
    expect(row).toMatchObject({ accountId: "77", accountName: "Golf Cars of Louisiana", connectedBy: owner.id });
    expect(unseal(row!.refreshToken)).toBe("R0");
    const again = await finishConnect(db, { code: "c1", state }, { tokenRequest: tokens, fetchFn: account("77", "x") });
    expect(again.ok).toBe(false);
  });

  it("refuses another business's Lightspeed account when the guard is set", async () => {
    process.env.LIGHTSPEED_ACCOUNT_ID = "77";
    const r = await beginConnect(db, owner);
    const state = new URL((r as { url: string }).url).searchParams.get("state");
    const done = await finishConnect(db, { code: "c1", state }, { tokenRequest: tokens, fetchFn: account("53322", "Southern Specialty Products") });
    expect(done.ok).toBe(false);
    expect(done.message).toMatch(/not Golf Cars/);
    expect(await db.select().from(lightspeedConnection)).toHaveLength(0);
  });
});

describe("reading shops and employees", () => {
  let db: Db;
  const ls: LightspeedAdmin = {
    listShops: async () => [
      { id: "11", name: "GCOFLA - Westlake", archived: false }, { id: "12", name: "Bossier City", archived: false },
      { id: "13", name: "Baton Rouge", archived: false }, { id: "14", name: "New Orleans", archived: false }, { id: "15", name: "Warehouse", archived: false },
    ],
    listEmployees: async () => [
      { id: "1", firstName: "Demo", lastName: "Owner", email: "owner@example.com", archived: false },
      { id: "40", firstName: "Pat", lastName: "Seller", email: "pat@gcofla.com", archived: false },
      { id: "41", firstName: "No", lastName: "Mail", email: null, archived: false },
    ],
  };
  beforeEach(async () => { db = await memoryDb(); await seedDemo(db); await db.update(people).set({ lightspeedEmployeeId: null }).where(eq(people.id, "p_owner")); });

  it("matches each store to its shop by name and lists the rest", async () => {
    await db.update(stores).set({ lightspeedShopId: null });   // a read fills only stores with no shop yet; the demo's are made up
    const lines = await syncShops(db, ls, owner.id);
    const got = Object.fromEntries((await db.select().from(stores)).map((s) => [s.id, s.lightspeedShopId]));
    expect(got).toMatchObject({ westlake: "11", bossier: "12", "baton-rouge": "13", "new-orleans": "14" });
    expect(lines.at(-1)).toMatch(/Warehouse \(15\)/);
    expect((await db.select().from(auditEvents).where(eq(auditEvents.action, "lightspeed_shop_set"))).length).toBeGreaterThan(0);
  });

  it("keeps the employee list and links staff by email", async () => {
    const r = await syncEmployees(db, ls);
    expect(r).toMatchObject({ read: 3, linked: 1 });
    const [p] = await db.select().from(people).where(eq(people.id, "p_owner"));
    expect(p!.lightspeedEmployeeId).toBe("1");
    expect(await db.select().from(lsEmployees)).toHaveLength(3);
  });

  it("an owner adds an employee as staff with a role; a non-gcofla email is refused", async () => {
    await syncEmployees(db, ls);
    expect((await addEmployeeAsStaff(db, shop, { employeeId: "40", role: "sales", storeId: null })).ok).toBe(false);
    expect((await addEmployeeAsStaff(db, owner, { employeeId: "41", role: "sales", storeId: null })).ok).toBe(false);
    const r = await addEmployeeAsStaff(db, owner, { employeeId: "40", role: "sales", storeId: "bossier" });
    expect(r.ok).toBe(true);
    const [p] = await db.select().from(people).where(eq(people.email, "pat@gcofla.com"));
    expect(p).toMatchObject({ role: "sales", storeId: "bossier", lightspeedEmployeeId: "40", active: true });
    expect((await addEmployeeAsStaff(db, owner, { employeeId: "40", role: "sales", storeId: null })).ok).toBe(false);
  });
});
