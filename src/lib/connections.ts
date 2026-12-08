// What the home page and /api/health say about each outside system. An adapter's name only says which
// code is loaded, not whether anything is connected: production always loads the real Lightspeed
// reader (laptops and previews once the API client is set), before any owner has connected the
// company account, and the GCR and Graph adapters are stubs that refuse every call.

import type { Db } from "@/db/client";
import type { Adapters } from "@/adapters";
import { LightspeedClient } from "@/adapters/lightspeed/client";
import { connectionStatus } from "./lightspeedConnect";
import { keyOn } from "./sealed";

export type LightspeedState = "demo" | "client not set" | "token key not set" | "not connected" | "connected";

export type Connections = {
  lightspeed: LightspeedState | "unknown";   // "unknown": the database couldn't be read to tell
  lightspeedAccount: string | null;          // the connected account's name, only when "connected"
  website: string;
  deqWorkbook: string;
};

// Checked in this order, so the answer is the first thing to fix.
export function lightspeedState(s: { adapterName: string; clientSet: boolean; keySet: boolean; connected: boolean }): LightspeedState {
  if (s.adapterName === "fake") return "demo";
  if (!s.clientSet) return "client not set";
  if (!s.keySet) return "token key not set";
  if (!s.connected) return "not connected";
  return "connected";
}

export function adapterLabel(name: string): string {
  if (name === "fake") return "demo";
  // Stubs that refuse every call for now: these labels change once the GCR and Graph adapters are built.
  if (name === "gcr" || name === "graph") return "not connected";
  return name;
}

// Never throws: the health check has to answer when the database is down. Takes the database or the
// promise of it, since getDb() itself fails when the database can't be opened. The connection row is
// the last check, so a database that can't be read makes the answer "unknown" only when every
// setting before it is in place.
export async function connections(db: Db | Promise<Db>, a: Adapters): Promise<Connections> {
  let row: Awaited<ReturnType<typeof connectionStatus>> = null, dbDown = false;
  try { row = await connectionStatus(await db); } catch { dbDown = true; }
  const state = lightspeedState({ adapterName: a.lightspeed.name, clientSet: LightspeedClient.configured(), keySet: keyOn(), connected: row !== null });
  const lightspeed = dbDown && state === "not connected" ? "unknown" : state;
  return {
    lightspeed,
    lightspeedAccount: lightspeed === "connected" && row ? row.accountName || `account ${row.accountId}` : null,
    website: adapterLabel(a.website.name),
    deqWorkbook: adapterLabel(a.deqWorkbook.name),
  };
}
