// Production never uses a fake: with nothing set up, Lightspeed, the website and the DEQ workbook
// each say "not connected" and the step stays open. Previews, laptops and tests keep the fakes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { memoryDb, type Db } from "@/db/client";
import { DEMO, seedDemo } from "@/db/seed";
import { journal, lightspeedConnection, units } from "@/db/schema";
import { adapters, setAdapters } from "@/adapters";
import { LightspeedClient } from "@/adapters/lightspeed/client";
import { DbTokens } from "@/adapters/lightspeed/tokens";
import { NotConnectedError } from "@/adapters/errors";
import { runOutside } from "@/lib/journal";
import { markSold } from "@/lib/close/markSold";
import { seal } from "@/lib/sealed";
import { owner } from "./helpers";

const KEYS = ["LIGHTSPEED_CLIENT_ID", "LIGHTSPEED_CLIENT_SECRET", "WEBSITE_ADAPTER", "GRAPH_DEQ_WORKBOOK_ID"] as const;

// VERCEL_ENV as given, and no adapter key unless it is set here. Put back after each test.
function env(vercel: string | undefined, set: Partial<Record<(typeof KEYS)[number], string>> = {}) {
  vi.stubEnv("VERCEL_ENV", vercel);
  for (const k of KEYS) vi.stubEnv(k, set[k]);
}

beforeEach(() => { setAdapters(null); });
afterEach(() => { setAdapters(null); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("production", () => {
  it("builds the real adapters even with no keys set", () => {
    env("production");
    const a = adapters();
    expect(a.lightspeed).toBeInstanceOf(LightspeedClient);
    expect([a.lightspeed.name, a.website.name, a.deqWorkbook.name]).toEqual(["lightspeed", "gcr", "graph"]);
  });

  it("can't find the demo sale: Lightspeed says not connected, so Mark sold stops", async () => {
    env("production");
    const db = await memoryDb();
    await seedDemo(db);   // the demo cart is here; a Lightspeed connection isn't
    const net = vi.fn<typeof fetch>();
    const lightspeed = new LightspeedClient(new DbTokens(async () => db), net);
    await expect(lightspeed.findSaleBySerial(DEMO.soldSerial)).rejects.toBeInstanceOf(NotConnectedError);
    const r = await markSold(db, { ...adapters(), lightspeed }, owner, { unitId: "unit_demo1", expectedVersion: 1 });
    expect(r).toEqual({ ok: false, failures: [{ check: "lightspeed", message: expect.stringMatching(/Lightspeed isn't connected yet/) }] });
    expect((await db.select().from(units).where(eq(units.id, "unit_demo1")))[0]!.state).toBe("in_stock");
    expect(net).not.toHaveBeenCalled();
  });

  it("a DEQ row and a delist wait as not connected, never done, and can be started again", async () => {
    env("production");
    const db = await memoryDb();
    const a = adapters();
    const row = { saleDate: "2026-12-08", store: "Bossier", serial: DEMO.soldSerial, model: "Onward 4PL Lithium", customer: "Demo Buyer", salesperson: "Demo Salesperson", sale: 14995, cost: 11700, gp: 3295, lsvTires: false, floorplanToPay: null };
    const deq = { key: "deal_1:unit_demo1:deq_workbook", system: "graph", action: "append DEQ row", subject: "unit:unit_demo1" };
    expect(await runOutside(db, deq, () => a.deqWorkbook.append(row))).toMatchObject({ state: "not_connected", reused: false });
    expect(await runOutside(db, deq, () => a.deqWorkbook.append(row))).toMatchObject({ state: "not_connected", reused: false });
    expect((await db.select().from(journal).where(eq(journal.key, deq.key)))[0]).toMatchObject({ state: "not_connected", attempts: 2 });
    const delist = await runOutside(db, { key: "deal_1:unit_demo1:delist:lst_1", system: "website", action: "delist on gcr", subject: "unit:unit_demo1" }, () => a.website.delist("gcr-1"));
    expect(delist.state).toBe("not_connected");
  });
});

describe("a Lightspeed connection whose API keys were taken out of Vercel", () => {
  let db: Db;
  beforeEach(async () => {
    vi.stubEnv("TOKEN_KEY", "k".repeat(40));
    db = await memoryDb();
    // The stored sign-in ran out a minute ago, so the next read needs a renewal.
    await db.insert(lightspeedConnection).values({ accountId: "77", refreshToken: seal("R0"), accessToken: seal("A0"), expiresAt: new Date(Date.now() - 60_000) });
  });

  it.each([{}, { LIGHTSPEED_CLIENT_ID: "cid" }, { LIGHTSPEED_CLIENT_SECRET: "csecret" }])("can't renew the sign-in and sends nothing to Lightspeed (%o)", async (set) => {
    env("production", set);
    const net = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", net);   // the token request uses the global fetch
    const tokens = new DbTokens(async () => db);   // the real token request
    await expect(tokens.access()).rejects.toThrow(/Lightspeed API client isn't set in Vercel \(LIGHTSPEED_CLIENT_ID and LIGHTSPEED_CLIENT_SECRET\)/);
    await expect(new LightspeedClient(tokens, net).findSaleBySerial(DEMO.soldSerial)).rejects.toBeInstanceOf(NotConnectedError);
    expect(net).not.toHaveBeenCalled();
  });

  it("with both keys set, the renewal sends them", async () => {
    env("production", { LIGHTSPEED_CLIENT_ID: "cid", LIGHTSPEED_CLIENT_SECRET: "csecret" });
    const net = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ access_token: "A1", refresh_token: "R1", expires_in: 3600 }), { status: 200 }));
    vi.stubGlobal("fetch", net);
    expect((await new DbTokens(async () => db).access()).token).toBe("A1");
    expect(JSON.parse(String(net.mock.calls[0]![1]!.body))).toMatchObject({ client_id: "cid", client_secret: "csecret", grant_type: "refresh_token", refresh_token: "R0" });
  });
});

describe("previews, laptops and tests", () => {
  it.each([undefined, "preview", "development"])("VERCEL_ENV=%s keeps the fakes, demo sale and all", async (vercel) => {
    env(vercel);
    const a = adapters();
    expect([a.lightspeed.name, a.website.name, a.deqWorkbook.name]).toEqual(["fake", "fake", "fake"]);
    expect((await a.lightspeed.findSaleBySerial(DEMO.soldSerial))?.saleId).toBe("70001");
  });

  it("a preview with the keys set uses the real ones, as before", () => {
    env("preview", { LIGHTSPEED_CLIENT_ID: "cid", LIGHTSPEED_CLIENT_SECRET: "csecret", WEBSITE_ADAPTER: "gcr", GRAPH_DEQ_WORKBOOK_ID: "wb" });
    const a = adapters();
    expect([a.lightspeed.name, a.website.name, a.deqWorkbook.name]).toEqual(["lightspeed", "gcr", "graph"]);
  });
});
