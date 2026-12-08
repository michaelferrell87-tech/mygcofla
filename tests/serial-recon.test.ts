import { describe, it, expect } from "vitest";
import { normalizeSerial, looksLikeSerial, reconcile, type SerialRow } from "@/lib/serialRecon";
import { parseTable, readDeq, readMotorcode, mapStore } from "@/lib/serialReconInput";

const row = (p: Partial<SerialRow> & Pick<SerialRow, "source" | "serial">): SerialRow =>
  ({ store: "Bossier", ref: "t", sold: null, ...p });

describe("Serial normalizing", () => {
  it("ignores case, spaces and dashes but keeps letters", () => {
    expect(normalizeSerial(" zu2122-177287 ")).toBe("ZU2122177287");
    expect(normalizeSerial("ZU2122 177287")).toBe(normalizeSerial("ZU2122-177287"));
    expect(looksLikeSerial("TBD")).toBe(false);
    expect(looksLikeSerial("")).toBe(false);
    expect(looksLikeSerial("pending serial")).toBe(false);
    expect(looksLikeSerial("ZU2122-177287")).toBe(true);
  });
});

describe("Reconcile", () => {
  it("a sold cart in all three, owner moved, is clean", () => {
    const r = reconcile([
      row({ source: "lightspeed", serial: "ZU2122-177287", sold: true }),
      row({ source: "deq", serial: "zu2122177287", sold: true }),
      row({ source: "motorcode", serial: "ZU2122-177287", sold: true }),
    ]);
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]!.issues).toEqual([]);
  });

  it("names what is missing for a sold cart", () => {
    const r = reconcile([row({ source: "deq", serial: "DF1934-997369", sold: true })]);
    expect(r.entries[0]!.issues).toContain("sold but not in Lightspeed");
    expect(r.entries[0]!.issues).toContain("sold but not in Motorcode");
  });

  it("flags DEQ row whose Motorcode profile still belongs to the store", () => {
    const r = reconcile([
      row({ source: "lightspeed", serial: "TN2601-709140", sold: true }),
      row({ source: "deq", serial: "TN2601-709140", sold: true, motorcodeDone: true }),
      row({ source: "motorcode", serial: "TN2601-709140", sold: false }),
    ]);
    expect(r.entries[0]!.issues).toContain("DEQ row but Motorcode still shows the store as owner");
  });

  it("does not expect a DEQ row for a fleet cart", () => {
    const r = reconcile([
      row({ source: "lightspeed", serial: "RF2628-764368", sold: false }),
      row({ source: "motorcode", serial: "RF2628-764368", sold: false, fleet: true }),
    ]);
    expect(r.entries[0]!.issues).toEqual([]);
  });

  it("flags a store that differs and a duplicate row", () => {
    const r = reconcile([
      row({ source: "lightspeed", serial: "AB1234-567890", store: "Bossier" }),
      row({ source: "deq", serial: "AB1234-567890", store: "Baton Rouge", sold: true }),
      row({ source: "deq", serial: "AB1234-567890", store: "Baton Rouge", sold: true }),
    ]);
    const issues = r.entries[0]!.issues;
    expect(issues).toContain("store differs: Baton Rouge / Bossier");
    expect(issues).toContain("2 rows in DEQ");
  });

  it("flags a likely typo across sources but never merges it", () => {
    const r = reconcile([
      row({ source: "lightspeed", serial: "FT2721-822190", sold: true }),
      row({ source: "deq", serial: "FT2721-822910", sold: true }),     // swapped digits
      row({ source: "motorcode", serial: "FT2721-822190", sold: true }),
    ]);
    expect(r.entries).toHaveLength(2);
    expect(r.near).toEqual([{ a: "FT2721822910", b: "FT2721822190", why: "two characters swapped" }].map((n) => expect.objectContaining({ why: n.why })));
  });

  it("does not call neighbouring serials in the same source a typo", () => {
    const r = reconcile([
      row({ source: "deq", serial: "ZU2122-177287", sold: true }),
      row({ source: "deq", serial: "ZU2122-177288", sold: true }),
    ]);
    expect(r.near).toEqual([]);
  });

  it("skips cells that are not serials and counts by store", () => {
    const r = reconcile([row({ source: "deq", serial: "TBD", sold: true }), row({ source: "deq", serial: "AB1234-567890", sold: true })]);
    expect(r.skipped).toHaveLength(1);
    expect(r.counts["Bossier"]!["serials"]).toBe(1);
  });
});

describe("Reading exports", () => {
  it("parses quoted CSV and tab text", () => {
    expect(parseTable('a,"b, c","d ""q"""\n1,2,3')).toEqual([["a", "b, c", 'd "q"'], ["1", "2", "3"]]);
    expect(parseTable("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("reads the DEQ SOLD tab by its header and maps site codes", () => {
    const t = "\tSite\tDATE SOLD\tLS SALE ID\tCUSTOMER\tSALE TYPE\tSERIAL NUMBER\tMOTORCODE\n\t\t\t\t\tJANUARY\t\t\n1\tBC\t1/12/2026\t78341\tX\tRetail\tDF1934-997369\tFALSE\n2\tNO\t1/5/2026\t78132\tY\tRental\tZU2128-190245\tTRUE\n";
    const rows = readDeq(t);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ store: "Bossier", motorcodeDone: false, sold: true });
    expect(rows[1]).toMatchObject({ store: "New Orleans", motorcodeDone: true, fleet: true });
    expect(rows[0]!.ref).toContain("LS sale 78341");
  });

  it("treats a Motorcode cart owned by a store as unsold", () => {
    const rows = readMotorcode("Serial,Owner,Dealer\nAB1234-567890,Golf Cars of Louisiana,Bossier\nAB1234-567891,Jane Doe,Westlake\n");
    expect(rows.map((r) => r.sold)).toEqual([false, true]);
    expect(mapStore("Metairie")).toBe("New Orleans");
  });
});
