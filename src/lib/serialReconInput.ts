// Reads the three phase 0 exports (CSV or tab-separated) into SerialRows. Column names differ by export,
// so each source finds its columns by header words. Guesses are marked GUESS until Michael confirms them.

import type { SerialRow, Source } from "./serialRecon";

/** Minimal CSV/TSV parser: quoted fields, doubled quotes, CRLF. Picks tab when the first line has tabs. */
export function parseTable(text: string): string[][] {
  const delim = (text.split(/\r?\n/, 1)[0] ?? "").includes("\t") ? "\t" : ",";
  const out: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"' && cell === "") q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); out.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); out.push(row); }
  return out;
}

const norm = (h: string) => h.toLowerCase().replace(/\s+/g, " ").trim();

/** Finds the header row (the first row naming a serial column) and returns column lookups. */
function header(rows: string[][]): { at: number; col: (...words: string[]) => number } {
  const at = rows.findIndex((r) => r.some((c) => /serial|vin/.test(norm(c))));
  if (at < 0) throw new Error("No serial column found in the header");
  const h = rows[at]!.map(norm);
  const col = (...words: string[]) => h.findIndex((c) => words.some((w) => c === w || c.includes(w)));
  return { at, col };
}

/** Store names in MyGCOFLA. Each source spells them its own way. */
export function mapStore(raw: string | undefined | null): string | null {
  const s = (raw ?? "").toLowerCase().trim();
  if (!s) return null;
  if (/^bc$|bossier|shreveport/.test(s)) return "Bossier";
  if (/^br$|baton/.test(s)) return "Baton Rouge";
  if (/^wl$|westlake|lake charles/.test(s)) return "Westlake";
  if (/^no$|new orleans|metairie|n\.o\./.test(s)) return "New Orleans";
  return null;
}

const truthy = (v: string | undefined) => /^(true|y|yes|x|1|done|✓)$/i.test((v ?? "").trim());
const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");

/**
 * Sold with DEQ, "SOLD <year>" tab. Confirmed from the live workbook header (Dec 8): Site, DATE SOLD,
 * LS SALE ID, CUSTOMER, SALE TYPE, NEW OR USED, MAKE/MODEL, SERIAL NUMBER, YEAR, ..., MOTORCODE, DEQ #.
 * Site codes BC, BR, WL, NO. GUESS: MOTORCODE TRUE means the owner transfer was done.
 */
export function readDeq(text: string, tab = "SOLD 2026"): SerialRow[] {
  const rows = parseTable(text);
  const { at, col } = header(rows);
  const iSerial = col("serial"), iSite = col("site"), iSale = col("ls sale id"), iMc = col("motorcode"), iType = col("sale type");
  const out: SerialRow[] = [];
  rows.slice(at + 1).forEach((r, k) => {
    const serial = cell(r, iSerial);
    if (!serial) return;
    const type = cell(r, iType).toLowerCase();
    out.push({
      source: "deq", serial, store: mapStore(cell(r, iSite)), sold: true,
      ref: `${tab} row ${at + k + 2}${cell(r, iSale) ? `, LS sale ${cell(r, iSale)}` : ""}`,
      fleet: /rental|lease|fleet/.test(type),
      motorcodeDone: iMc >= 0 && cell(r, iMc) !== "" ? truthy(cell(r, iMc)) : null,
    });
  });
  return out;
}

/**
 * Lightspeed serialized items export. GUESS: columns named like "Serial", "Shop" (or "Location"),
 * "Item"/"Description", "Sale ID" and a status/quantity column. Adjust once the real export arrives.
 */
export function readLightspeed(text: string): SerialRow[] {
  const rows = parseTable(text);
  const { at, col } = header(rows);
  const iSerial = col("serial"), iShop = col("shop", "location", "store"), iSale = col("sale id", "sale"),
    iItem = col("item id", "system id", "item"), iStatus = col("status", "sold"), iQty = col("qoh", "qty", "quantity");
  return rows.slice(at + 1).filter((r) => cell(r, iSerial)).map((r, k) => {
    const status = cell(r, iStatus).toLowerCase();
    const sold = cell(r, iSale) ? true : /sold|complete/.test(status) ? true : iQty >= 0 && cell(r, iQty) !== "" ? Number(cell(r, iQty)) <= 0 : null;
    return {
      source: "lightspeed" as Source, serial: cell(r, iSerial), store: mapStore(cell(r, iShop)), sold,
      ref: `row ${at + k + 2}${cell(r, iItem) ? `, item ${cell(r, iItem)}` : ""}${cell(r, iSale) ? `, sale ${cell(r, iSale)}` : ""}`,
    };
  });
}

/**
 * Motorcode 2.0 cart/owner export. GUESS: "Serial"/"VIN", an owner or customer column, a dealer or
 * location column, and a profile id. A cart counts as sold when its owner isn't a store.
 */
export function readMotorcode(text: string): SerialRow[] {
  const rows = parseTable(text);
  const { at, col } = header(rows);
  const iSerial = col("serial", "vin"), iOwner = col("owner", "customer"), iLoc = col("dealer", "location", "store"),
    iId = col("profile", "id"), iFleet = col("rental", "fleet");
  return rows.slice(at + 1).filter((r) => cell(r, iSerial)).map((r, k) => {
    const owner = cell(r, iOwner);
    const ownerIsStore = !owner || /golf cars of louisiana|gcofla|gcla/i.test(owner) || mapStore(owner) !== null;
    return {
      source: "motorcode" as Source, serial: cell(r, iSerial), store: mapStore(cell(r, iLoc)),
      sold: iOwner >= 0 ? !ownerIsStore : null, fleet: truthy(cell(r, iFleet)),
      ref: `row ${at + k + 2}${cell(r, iId) ? `, profile ${cell(r, iId)}` : ""}`,
    };
  });
}
