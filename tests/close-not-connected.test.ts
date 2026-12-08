// Production's stubs: the website (GCR) and the DEQ workbook (Graph) aren't connected. The close still
// finishes and says what a person does by hand, adds nothing to "What needs someone" or to the hand
// checks, and shows a shop role no price. With the fakes, the steps read as they always have.
import { afterEach, describe, expect, it } from "vitest";
import { world, owner, shop } from "./helpers";
import { adapters, setAdapters } from "@/adapters";
import { GcrWebsite } from "@/adapters/website/gcr";
import { GraphDeqWorkbook } from "@/adapters/graph/deq";
import { markSold } from "@/lib/close/markSold";
import { exceptions, type ExceptionItem } from "@/lib/exceptions";
import { unitView } from "@/lib/unitView";
import { closeSteps, type CloseFacts, type StepView } from "@/lib/status";
import { seesCommission } from "@/lib/auth";
import { listings } from "@/db/schema";

const DEQ_BY_HAND = "In MyGCOFLA. The workbook copy isn't automatic yet.";
const SITE_BY_HAND = "MyGCOFLA isn't connected to the website yet. If this cart is listed, take it down on the GCR site by hand.";
const GCR_SAYS = "The website isn't connected to MyGCOFLA yet. Do this one on the GCR site by hand.";
// The home page items the DEQ and website steps can raise.
const CLOSE_KINDS = ["deq_missing", "listed_after_sale", "step_unclear"];

afterEach(() => { setAdapters(null); });

// The demo cart closed through adapters(), with production's stubs or the fakes. "none": no listing
// in MyGCOFLA, as in production, where GCR can't list. "gcr": the demo listing, live on GCR.
async function close(o: { stubs: boolean; paid: boolean; listing: "none" | "gcr" }) {
  const w = await world();
  if (o.paid) w.lightspeed.pay("70001", "pay-2", 1149450);
  if (o.listing === "none") await w.db.delete(listings);
  else await w.db.update(listings).set({ website: "gcr" });
  setAdapters(o.stubs ? { lightspeed: w.lightspeed, website: new GcrWebsite(), deqWorkbook: new GraphDeqWorkbook() } : w.a);
  const r = await markSold(w.db, adapters(), owner, { unitId: "unit_demo1", expectedVersion: 1 });
  if (!r.ok) throw new Error(`close failed: ${r.failures.map((f) => f.message).join(" ")}`);
  const v = (await unitView(w.db, "unit_demo1"))!;
  return { r, v, home: await exceptions(w.db), step: (key: string) => v.steps.find((s) => s.key === key) };
}

// Each close-step line the cart page shows a shop role (it hides commission from them).
const shopLines = (steps: StepView[]) => steps.filter((s) => s.key !== "commission" || seesCommission(shop)).map((s) => `${s.label}: ${s.detail}`);
const kinds = (list: ExceptionItem[]) => list.map((e) => e.kind).sort();

describe("a close with the website and the DEQ workbook not connected", () => {
  it.each([{ paid: true }, { paid: false }])("paid in full $paid: DEQ done, website by hand, nothing raised", async ({ paid }) => {
    const c = await close({ stubs: true, paid, listing: "none" });
    expect(c.r.steps.deq_workbook).toBe("not_connected");
    expect(c.step("deq")).toMatchObject({ state: "done", detail: DEQ_BY_HAND });
    expect(c.step("website")).toMatchObject({ state: "manual", detail: SITE_BY_HAND });
    expect(c.v.site.publish).toBe(false);   // the Website card hides "Put on website"
    // The journal keeps the not-connected step, but it is no hand check and no home page item.
    expect(c.v.outside.some((j) => j.state === "not_connected")).toBe(true);
    expect(c.v.handChecks).toEqual([]);
    expect(c.home.filter((e) => CLOSE_KINDS.includes(e.kind))).toEqual([]);
    const fake = await close({ stubs: false, paid, listing: "none" });
    expect(kinds(c.home)).toEqual(kinds(fake.home));
    for (const line of shopLines(c.v.steps)) expect(line).not.toContain("$");
  });

  it("a cart still live on GCR after a confirmed sale names the hand delist, with no price in it", async () => {
    const c = await close({ stubs: true, paid: true, listing: "gcr" });
    expect(c.r.steps.website).toBe("not_connected");
    expect(c.step("website")).toMatchObject({ state: "problem", detail: `Still listed: ${GCR_SAYS}` });
    expect(c.v.handChecks).toEqual([]);
    for (const line of shopLines(c.v.steps)) expect(line).not.toContain("$");
    // MyGCOFLA knows this listing is live, so the home page still says so, also with no price.
    const item = c.home.find((e) => e.kind === "listed_after_sale");
    expect(item?.detail).toContain(GCR_SAYS);
    expect(item?.detail).not.toContain("$");
    expect(c.home.some((e) => e.kind === "step_unclear")).toBe(false);
  });

  it("the stubs' own messages carry no price", async () => {
    const site = new GcrWebsite();
    const said = await Promise.all([site.publish({} as never), site.update("x", {} as never), site.delist("x"), new GraphDeqWorkbook().append({} as never)]
      .map((p) => p.then(() => "", (e: Error) => e.message)));
    expect(said.slice(0, 3)).toEqual([GCR_SAYS, GCR_SAYS, GCR_SAYS]);
    for (const m of said) { expect(m).not.toBe(""); expect(m).not.toContain("$"); }
  });

  it("works the website step out from the facts", () => {
    const f: CloseFacts = { deq: null, commission: null, owner: null, dealCustomerId: "c", payment: "paid", listing: null, warranty: [], floorplan: null, qr: null };
    const site = (x: Partial<CloseFacts>) => closeSteps({ ...f, ...x }).find((s) => s.key === "website");
    expect(site({})).toMatchObject({ state: "manual", detail: SITE_BY_HAND });   // left out counts as not connected
    expect(site({ websiteConnected: false, listing: { state: "draft", lastError: GCR_SAYS } })).toMatchObject({ state: "manual", detail: SITE_BY_HAND });
    expect(site({ websiteConnected: true })).toMatchObject({ state: "done", detail: "Not listed" });
    expect(site({ websiteConnected: false, listing: { state: "delisted", lastError: null } })).toMatchObject({ state: "done", detail: "Taken off the website" });
  });
});

describe("with the fakes (previews and tests)", () => {
  it("the DEQ and website steps read as before, and the card can still list", async () => {
    const c = await close({ stubs: false, paid: true, listing: "none" });
    expect(c.step("deq")).toMatchObject({ state: "done", detail: "In MyGCOFLA and the workbook" });
    expect(c.step("website")).toMatchObject({ state: "done", detail: "Not listed" });
    expect(c.v.site.publish).toBe(true);
  });
});
