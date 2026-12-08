// Which outside systems the app talks to. Real ones once their keys are set; fakes otherwise, so a
// laptop or a preview works with nothing connected. Tests swap in their own with setAdapters().

import type { LightspeedReader } from "./lightspeed/types";
import type { WebsiteAdapter } from "./website/types";
import type { DeqWorkbook } from "./graph/deq";
import { FakeLightspeed } from "./lightspeed/fake";
import { LightspeedClient } from "./lightspeed/client";
import { FakeWebsite } from "./website/fake";
import { GcrWebsite } from "./website/gcr";
import { FakeDeqWorkbook, GraphDeqWorkbook } from "./graph/deq";
import { demoLightspeed } from "@/db/seed";
import { getDb } from "@/db/client";
import { DbTokens } from "./lightspeed/tokens";

export type Adapters = { lightspeed: LightspeedReader; website: WebsiteAdapter; deqWorkbook: DeqWorkbook };

// On globalThis for the same reason as the database: one set for pages and API routes alike.
const g = globalThis as unknown as { __mygcoflaAdapters?: Adapters | null };

export function adapters(): Adapters {
  if (g.__mygcoflaAdapters) return g.__mygcoflaAdapters;
  const lightspeed = LightspeedClient.configured() ? new LightspeedClient(new DbTokens(getDb)) : demoLightspeed(new FakeLightspeed());
  const site = process.env.WEBSITE_ADAPTER === "gcr" ? new GcrWebsite() : new FakeWebsite();
  const deqWorkbook = process.env.GRAPH_DEQ_WORKBOOK_ID ? new GraphDeqWorkbook() : new FakeDeqWorkbook();
  g.__mygcoflaAdapters = { lightspeed, website: site, deqWorkbook };
  return g.__mygcoflaAdapters;
}

export function setAdapters(a: Adapters | null) { g.__mygcoflaAdapters = a; }
