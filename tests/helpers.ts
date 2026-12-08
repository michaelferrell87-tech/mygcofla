import { memoryDb } from "@/db/client";
import { seedDemo, demoLightspeed } from "@/db/seed";
import { FakeLightspeed } from "@/adapters/lightspeed/fake";
import { FakeWebsite } from "@/adapters/website/fake";
import { FakeDeqWorkbook } from "@/adapters/graph/deq";
import type { Actor } from "@/lib/auth";

export async function world() {
  const db = await memoryDb();
  await seedDemo(db);
  const lightspeed = demoLightspeed(new FakeLightspeed());
  const website = new FakeWebsite();
  website.live.set("fake-demo-1", {} as never);   // the demo cart is live on the fake site
  const deqWorkbook = new FakeDeqWorkbook();
  return { db, a: { lightspeed, website, deqWorkbook }, lightspeed, website, deqWorkbook };
}

export const owner: Actor = { id: "p_owner", name: "Demo Owner", role: "owner", lightspeedEmployeeId: "1", canSeeCommission: true, storeId: "bossier", duties: [] };
export const shop: Actor = { id: "p_shop", name: "Demo Lot Tech", role: "shop", lightspeedEmployeeId: null, canSeeCommission: false, storeId: "bossier", duties: [] };
