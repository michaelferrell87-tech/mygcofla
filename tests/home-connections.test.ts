// The home page's Connections line and setup items. An owner gets the whole line, with a link to the
// Lightspeed screen, and the setup still to finish in "What needs someone"; everyone else gets one
// plain sentence, only when Lightspeed can't be used, and never a setting's name or the account.
import { afterEach, describe, expect, it, vi } from "vitest";
import { inArray } from "drizzle-orm";
import { renderToStaticMarkup } from "react-dom/server";
import type { Role } from "@/lib/auth";
import { getDb, type Db } from "@/db/client";
import { lightspeedConnection, stores } from "@/db/schema";
import { seal } from "@/lib/sealed";
import { connections, type Connections } from "@/lib/connections";
import { connectionLine, lineText, type Part } from "@/lib/connectionCopy";
import { setupItems, setupWho } from "@/lib/setupItems";
import { setAdapters, type Adapters } from "@/adapters";
import Home from "../app/page";
import { world } from "./helpers";

// The home page reads who is signed in from the dev_as cookie (AUTH_MODE=dev).
const signedIn = vi.hoisted(() => ({ id: "p_owner" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (n === "dev_as" ? { value: signedIn.id } : undefined) }) }));

afterEach(() => { vi.unstubAllEnvs(); setAdapters(null); });

type State = Connections["lightspeed"];
const STATES: State[] = ["demo", "client not set", "token key not set", "not connected", "connected", "unknown"];
const OTHERS: Role[] = ["manager", "sales", "office", "shop"];

// What connections() gives: production's GCR and Graph stubs say "not connected", the fakes "demo".
const conn = (lightspeed: State, over: Partial<Connections> = {}): Connections => ({
  lightspeed, lightspeedAccount: lightspeed === "connected" ? "Golf Cars of Louisiana" : null,
  website: lightspeed === "demo" ? "demo" : "not connected", deqWorkbook: lightspeed === "demo" ? "demo" : "not connected", ...over,
});

const REST = " · Website: not connected yet; carts are listed and taken down on the GCR site by hand. · DEQ workbook: not connected yet; DEQ rows are kept in MyGCOFLA.";
const NOT_READY = "Lightspeed: setup isn't finished. Ask Claude to finish it, then connect on the Lightspeed screen.";
const NOT_YET = "Lightspeed isn't connected yet, so carts can't be marked sold. An owner connects it.";
const CANT_CHECK = "Lightspeed: can't check right now. Try again in a minute.";
const DEMO = "Demo: Lightspeed, the website and the DEQ workbook are stand-ins.";

const OWNER_SEES: Record<State, string> = {
  "client not set": NOT_READY + REST,
  "token key not set": NOT_READY + REST,
  "not connected": "Lightspeed: ready to connect on the Lightspeed screen." + REST,
  connected: "Lightspeed: connected (Golf Cars of Louisiana)." + REST,
  unknown: CANT_CHECK + REST,
  demo: DEMO,
};
const OTHERS_SEE: Record<State, string | null> = {
  "client not set": NOT_YET, "token key not set": NOT_YET, "not connected": NOT_YET, connected: null, unknown: CANT_CHECK, demo: DEMO,
};

const links = (parts: Part[] | null) => (parts ?? []).filter((p) => typeof p !== "string");

describe("the Connections line", () => {
  it.each(STATES)("%s: what an owner reads", (s) => {
    expect(lineText(connectionLine(conn(s), "owner"))).toBe(OWNER_SEES[s]);
  });

  it.each(STATES)("%s: what every other role reads", (s) => {
    for (const r of OTHERS) {
      const line = connectionLine(conn(s), r);
      expect(line && lineText(line)).toBe(OTHERS_SEE[s]);
    }
  });

  it("an owner's line links to the Lightspeed screen once in every state, on the words the copy names", () => {
    const toScreen = (s: State) => (s === "client not set" || s === "token key not set" || s === "not connected" ? "Lightspeed screen" : "Lightspeed");
    for (const s of STATES) expect(links(connectionLine(conn(s), "owner"))).toEqual([{ text: toScreen(s), href: "/lightspeed" }]);
  });

  it("a website or workbook label other than not connected is shown as it is", () => {
    expect(lineText(connectionLine(conn("connected", { website: "demo", deqWorkbook: "sharepoint" }), "owner")))
      .toBe("Lightspeed: connected (Golf Cars of Louisiana). · Website: demo. · DEQ workbook: sharepoint.");
  });

  it("nothing another role can see names a setting, a service or the account, or links anywhere", () => {
    const unlinked = [{ name: "Bossier", lightspeedShopId: null }];
    for (const s of STATES) for (const r of OTHERS) {
      const line = connectionLine(conn(s), r);
      const seen = [lineText(line), ...setupItems(conn(s), unlinked, r).flatMap((e) => [e.title, e.detail])];
      for (const text of seen) expect(text).not.toMatch(/client|token|vercel|graph|golf cars/i);
      expect(links(line)).toEqual([]);
    }
  });
});

// Production's adapters by name only: the real Lightspeed reader and the GCR and Graph stubs.
const live = { lightspeed: { name: "lightspeed" }, website: { name: "gcr" }, deqWorkbook: { name: "graph" } } as unknown as Adapters;
const downDb = { select: () => { throw new Error("database down"); } } as unknown as Db;
const storeLinks = (db: Db) => db.select({ name: stores.name, lightspeedShopId: stores.lightspeedShopId }).from(stores);
const RED = (title: string) => [{ kind: "setup_lightspeed", title, detail: "Connect it on the Lightspeed screen", href: "/lightspeed", tone: "red" }];

// The demo stores (all linked) with Lightspeed's settings in place; connected once the row is there.
async function stores4({ connected }: { connected: boolean }) {
  vi.stubEnv("LIGHTSPEED_CLIENT_ID", "cid");
  vi.stubEnv("LIGHTSPEED_CLIENT_SECRET", "csecret");
  vi.stubEnv("TOKEN_KEY", "k".repeat(40));
  const { db } = await world();
  if (connected) await db.insert(lightspeedConnection).values({ accountId: "77", accountName: "Golf Cars of Louisiana", refreshToken: seal("R0") });
  return db;
}
const unlink = (db: Db, ids: string[]) => db.update(stores).set({ lightspeedShopId: null }).where(inArray(stores.id, ids));

describe("setup items in What needs someone", () => {
  it("connected, with two stores not linked to their Lightspeed shops: one amber item naming both", async () => {
    const db = await stores4({ connected: true });
    await unlink(db, ["new-orleans", "bossier"]);
    const c = await connections(db, live);
    expect(c.lightspeed).toBe("connected");
    const items = setupItems(c, await storeLinks(db), "owner");
    expect(items).toEqual([{ kind: "setup_store_shop", title: "Store not linked to its Lightspeed shop", detail: "Bossier, New Orleans", href: "/lightspeed", tone: "amber" }]);
    expect(setupWho(items[0]!.kind)).toBe("Owner");
  });

  it("connected, with every store linked: nothing", async () => {
    const db = await stores4({ connected: true });
    expect(setupItems(await connections(db, live), await storeLinks(db), "owner")).toEqual([]);
  });

  it("a manager, or any role but owner, gets none", async () => {
    const db = await stores4({ connected: true });
    await unlink(db, ["bossier"]);
    const c = await connections(db, live);
    for (const r of OTHERS) expect(setupItems(c, await storeLinks(db), r)).toEqual([]);
    for (const s of STATES) expect(setupItems(conn(s), await storeLinks(db), "manager")).toEqual([]);
  });

  it("not ready (the API client or the token key missing): the red Setup isn't finished item", async () => {
    const db = await stores4({ connected: false });
    vi.stubEnv("TOKEN_KEY", undefined);
    let c = await connections(db, live);
    expect(c.lightspeed).toBe("token key not set");
    expect(setupItems(c, await storeLinks(db), "owner")).toEqual(RED("Setup isn't finished"));
    vi.stubEnv("LIGHTSPEED_CLIENT_SECRET", undefined);
    c = await connections(db, live);
    expect(c.lightspeed).toBe("client not set");
    expect(setupItems(c, await storeLinks(db), "owner")).toEqual(RED("Setup isn't finished"));
  });

  it("ready but not connected: the red Lightspeed isn't connected item, Who Owner", async () => {
    const db = await stores4({ connected: false });
    const items = setupItems(await connections(db, live), await storeLinks(db), "owner");
    expect(items).toEqual(RED("Lightspeed isn't connected"));
    expect(setupWho(items[0]!.kind)).toBe("Owner");
  });

  it("demo gives none, even with stores unlinked", async () => {
    const w = await world();
    await unlink(w.db, ["bossier", "westlake"]);
    const c = await connections(w.db, w.a);
    expect(c.lightspeed).toBe("demo");
    expect(setupItems(c, await storeLinks(w.db), "owner")).toEqual([]);
  });

  it("unknown (the database can't be read) gives none", async () => {
    vi.stubEnv("LIGHTSPEED_CLIENT_ID", "cid");
    vi.stubEnv("LIGHTSPEED_CLIENT_SECRET", "csecret");
    vi.stubEnv("TOKEN_KEY", "k".repeat(40));
    const c = await connections(downDb, live);
    expect(c.lightspeed).toBe("unknown");
    expect(setupItems(c, [{ name: "Bossier", lightspeedShopId: null }], "owner")).toEqual([]);
  });

  it("only setup items say Owner in the Who column; every other kind keeps its duty holders", () => {
    for (const kind of ["deq_missing", "payment_unconfirmed", "commission_ready", "warranty_open", "step_unclear"]) expect(setupWho(kind)).toBeNull();
  });
});

describe("the home page", () => {
  // The page's HTML, and its words: links kept inline, other tags as spaces, escaped apostrophes put back.
  const page = async (personId: string) => {
    signedIn.id = personId;
    const html = renderToStaticMarkup(await Home());
    return { html, text: html.replace(/<\/?a\b[^>]*>/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ") };
  };

  it("the owner gets the line and the setup items, Who Owner; the lot tech one sentence, then nothing once connected", async () => {
    vi.stubEnv("AUTH_MODE", "dev");
    vi.stubEnv("VERCEL_ENV", undefined);
    vi.stubEnv("DATABASE_URL", undefined);   // the in-memory demo database, never a real one
    vi.stubEnv("LIGHTSPEED_CLIENT_ID", "cid");
    vi.stubEnv("LIGHTSPEED_CLIENT_SECRET", "csecret");
    vi.stubEnv("TOKEN_KEY", "k".repeat(40));
    setAdapters(live);
    const owner = await page("p_owner");
    expect(owner.text).toContain("Lightspeed isn't connected Connect it on the Lightspeed screen Owner");
    expect(owner.text).toContain(OWNER_SEES["not connected"]);
    expect(owner.html).toContain('<a href="/lightspeed">Connect it on the Lightspeed screen</a>');
    expect(owner.html).toContain('<a href="/lightspeed">Lightspeed screen</a>.');
    const shop = await page("p_shop");
    expect(shop.text).toContain(NOT_YET);
    expect(shop.text).not.toMatch(/Connect it on the Lightspeed screen|Website:|DEQ workbook:|Owner/);
    expect(shop.html).not.toContain("/lightspeed");

    // Connected, with Bossier not linked to its shop yet.
    const db = await getDb();
    await db.insert(lightspeedConnection).values({ accountId: "77", accountName: "Golf Cars of Louisiana", refreshToken: seal("R0") });
    await unlink(db, ["bossier"]);
    const owner2 = await page("p_owner");
    expect(owner2.text).toContain("Store not linked to its Lightspeed shop Bossier Owner");
    expect(owner2.text).toContain(OWNER_SEES.connected);
    expect(owner2.text).not.toContain("Lightspeed isn't connected");
    const shop2 = await page("p_shop");
    expect(shop2.text).not.toMatch(/Connections|Golf Cars|Store not linked|Lightspeed/);
  });
});
