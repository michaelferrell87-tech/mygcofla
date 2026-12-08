// What the home page and /api/health say is connected: worked out from the settings and the
// Lightspeed connection row, never from which adapter happens to be loaded.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, memoryDb, type Db } from "@/db/client";
import { lightspeedConnection } from "@/db/schema";
import { seal } from "@/lib/sealed";
import { adapterLabel, connections, lightspeedState } from "@/lib/connections";
import { setAdapters, type Adapters } from "@/adapters";
import { FakeWebsite } from "@/adapters/website/fake";
import { GcrWebsite } from "@/adapters/website/gcr";
import { FakeDeqWorkbook, GraphDeqWorkbook } from "@/adapters/graph/deq";
import { GET } from "../app/api/health/route";
import { world } from "./helpers";

afterEach(() => { vi.unstubAllEnvs(); setAdapters(null); });

// Only the names matter here: the real Lightspeed reader, and the GCR and Graph stubs production uses.
const live = { lightspeed: { name: "lightspeed" }, website: { name: "gcr" }, deqWorkbook: { name: "graph" } } as unknown as Adapters;
const downDb = { select: () => { throw new Error("database down"); } } as unknown as Db;

describe("lightspeedState", () => {
  const all = { adapterName: "lightspeed", clientSet: true, keySet: true, connected: true };

  it("gives each answer", () => {
    expect(lightspeedState({ ...all, adapterName: "fake" })).toBe("demo");
    expect(lightspeedState({ ...all, clientSet: false })).toBe("client not set");
    expect(lightspeedState({ ...all, keySet: false })).toBe("token key not set");
    expect(lightspeedState({ ...all, connected: false })).toBe("not connected");
    expect(lightspeedState(all)).toBe("connected");
  });

  it("names the first thing missing when several are", () => {
    const none = { adapterName: "fake", clientSet: false, keySet: false, connected: false };
    expect(lightspeedState(none)).toBe("demo");
    expect(lightspeedState({ ...none, adapterName: "lightspeed" })).toBe("client not set");
    expect(lightspeedState({ ...none, adapterName: "lightspeed", clientSet: true })).toBe("token key not set");
  });
});

describe("connections", () => {
  let db: Db;
  beforeEach(async () => {
    db = await memoryDb();
    vi.stubEnv("LIGHTSPEED_CLIENT_ID", "cid");
    vi.stubEnv("LIGHTSPEED_CLIENT_SECRET", "csecret");
    vi.stubEnv("TOKEN_KEY", "k".repeat(40));
  });
  const connect = (accountName: string, to: Db = db) => to.insert(lightspeedConnection).values({ accountId: "77", accountName, refreshToken: seal("R0") });

  it("says not connected until an owner connects the company account, even with the API client set", async () => {
    expect(await connections(db, live)).toEqual({ lightspeed: "not connected", lightspeedAccount: null, website: "not connected", deqWorkbook: "not connected" });
  });

  it("says connected, with the account's name, once the connection row is there", async () => {
    await connect("Golf Cars of Louisiana");
    expect(await connections(db, live)).toMatchObject({ lightspeed: "connected", lightspeedAccount: "Golf Cars of Louisiana" });
  });

  it("gives the account number when Lightspeed sent no name", async () => {
    await connect("");
    expect(await connections(db, live)).toMatchObject({ lightspeed: "connected", lightspeedAccount: "account 77" });
  });

  it("reads the settings now: a missing TOKEN_KEY or API client is named, and no account is shown", async () => {
    await connect("Golf Cars of Louisiana");
    vi.stubEnv("TOKEN_KEY", "too short");
    expect(await connections(db, live)).toMatchObject({ lightspeed: "token key not set", lightspeedAccount: null });
    vi.stubEnv("LIGHTSPEED_CLIENT_SECRET", undefined);
    expect(await connections(db, live)).toMatchObject({ lightspeed: "client not set", lightspeedAccount: null });
  });

  it("the demo adapters say demo, even with a connection row in the database", async () => {
    const w = await world();
    await connect("Golf Cars of Louisiana", w.db);
    expect(await connections(w.db, w.a)).toEqual({ lightspeed: "demo", lightspeedAccount: null, website: "demo", deqWorkbook: "demo" });
  });

  it("still answers when the database can't be read or opened", async () => {
    expect(await connections(downDb, live)).toEqual({ lightspeed: "unknown", lightspeedAccount: null, website: "not connected", deqWorkbook: "not connected" });
    expect(await connections(Promise.reject(new Error("can't open")), live)).toMatchObject({ lightspeed: "unknown" });
  });

  it("with the database down, a missing setting is still named, since it doesn't depend on the database", async () => {
    vi.stubEnv("TOKEN_KEY", undefined);
    expect(await connections(downDb, live)).toMatchObject({ lightspeed: "token key not set" });
  });
});

describe("website and DEQ workbook labels", () => {
  it("the fakes say demo, and the GCR and Graph stubs say not connected", () => {
    expect(adapterLabel(new FakeWebsite().name)).toBe("demo");
    expect(adapterLabel(new FakeDeqWorkbook().name)).toBe("demo");
    expect(adapterLabel(new GcrWebsite().name)).toBe("not connected");
    expect(adapterLabel(new GraphDeqWorkbook().name)).toBe("not connected");
  });

  it("passes any other adapter's name through", () => {
    expect(adapterLabel("sharepoint")).toBe("sharepoint");
  });
});

describe("/api/health", () => {
  it("gives the labels but never the account name, since anyone can open it", async () => {
    vi.stubEnv("DATABASE_URL", undefined);   // the in-memory demo database, never a real one
    vi.stubEnv("VERCEL_ENV", undefined);
    vi.stubEnv("LIGHTSPEED_CLIENT_ID", "cid");
    vi.stubEnv("LIGHTSPEED_CLIENT_SECRET", "csecret");
    vi.stubEnv("TOKEN_KEY", "k".repeat(40));
    setAdapters(live);
    await (await getDb()).insert(lightspeedConnection).values({ accountId: "77", accountName: "Golf Cars of Louisiana", refreshToken: seal("R0") });
    const text = await (await GET()).text();
    expect(JSON.parse(text)).toMatchObject({ db: "ok", lightspeed: "connected", website: "not connected", deqWorkbook: "not connected" });
    expect(text).not.toContain("Golf Cars");
  });
});
