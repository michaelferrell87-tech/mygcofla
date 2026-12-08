// The real Lightspeed Retail (R-Series) reader: one company connection, on the server only.
// Ported in spirit from MySSP's lib/ls/http.js (itself cloned from GCOFLA's own client in
// WORK-DESK-CRM): one token renewal at a time, and a pause when the request bucket is over 80%.
//
// PHASE 0 SEAM: the resource names below follow Lightspeed's R-Series API (Sale, SaleLine,
// Serialized, Item) and must be confirmed against GCOFLA's account before Mark sold uses them:
// that the four stores are four shops in one account, and that carts are serialized items.
// Production always uses this reader; laptops and previews use the fake one until LIGHTSPEED_CLIENT_ID
// and _SECRET are set. The sign-in itself is made on the Lightspeed screen (docs/LIGHTSPEED.md) and
// kept in the database (./tokens.ts).

import type { LightspeedReader, LsSale, LsSaleLine } from "./types";
import { RefusedError } from "../errors";
import { API_URL, DbTokens } from "./tokens";

const asArray = <T,>(v: T | T[] | null | undefined): T[] => (v ? (Array.isArray(v) ? v : [v]) : []);
const cents = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function bucketPause(level: string | null, drip: string | null): number {
  const [used, size] = String(level || "").split("/").map(Number);
  const rate = Number(drip) > 0 ? Number(drip) : 1;
  if (!(used && size && used > 0 && size > 0) || used <= size * 0.8) return 0;
  return Math.ceil(((used - size * 0.6) / rate) * 1000);
}

export type LsShop = { id: string; name: string; archived: boolean };
export type LsEmployee = { id: string; firstName: string; lastName: string; email: string | null; archived: boolean };

export class LightspeedClient implements LightspeedReader {
  readonly name = "lightspeed";
  private roomAt = 0;

  constructor(private tokens: DbTokens, private fetchFn: typeof fetch = fetch) {}

  // The app's Lightspeed API client is set (Vercel). Whether an owner has connected the company
  // account is known only from the database; until then every read says "not connected".
  static configured() {
    return Boolean(process.env.LIGHTSPEED_CLIENT_ID && process.env.LIGHTSPEED_CLIENT_SECRET);
  }

  // path: relative to the account ("Sale/1.json"), or a full "next page" address Lightspeed gave.
  private async get(path: string, query: Record<string, string> = {}): Promise<any> {
    if (this.roomAt > Date.now()) await sleep(Math.min(20_000, this.roomAt - Date.now()));
    let refused: string | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const { token, accountId } = await this.tokens.access(refused);
      const url = path.startsWith("https://") ? new URL(path) : new URL(`Account/${accountId}/${path}`, API_URL);
      if (!url.href.startsWith(API_URL)) throw new RefusedError("lightspeed", "Lightspeed sent a page address outside its API.");
      for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
      const r = await this.fetchFn(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: AbortSignal.timeout(25_000) });
      const pause = bucketPause(r.headers.get("x-ls-api-bucket-level"), r.headers.get("x-ls-api-drip-rate"));
      if (pause) this.roomAt = Date.now() + pause;
      if (r.status === 429) { await sleep(Math.max(pause, 2000)); continue; }
      if (r.status === 401 && !refused) { refused = token; continue; }
      if (!r.ok) throw new RefusedError("lightspeed", `Lightspeed answered ${r.status} on ${url.pathname.split("/").pop()}`, r.status);
      return r.json();
    }
    throw new RefusedError("lightspeed", "Lightspeed stayed busy. Try again in a minute.", 429);
  }

  // Every page of a list (V3 cursor paging: @attributes.next).
  private async all(path: string, key: string, query: Record<string, string> = {}): Promise<any[]> {
    const out: any[] = [];
    let data = await this.get(path, { limit: "100", ...query });
    for (let page = 0; page < 50; page++) {
      out.push(...asArray(data[key]));
      const next = data["@attributes"]?.next;
      if (!next) break;
      data = await this.get(next);
    }
    return out;
  }

  /** The account's shops (one per store). Read only. */
  async listShops(): Promise<LsShop[]> {
    return (await this.all("Shop.json", "Shop")).map((s) => ({ id: String(s.shopID), name: String(s.name ?? ""), archived: s.archived === "true" }));
  }

  /** The account's employees, with their first contact email. Read only. */
  async listEmployees(): Promise<LsEmployee[]> {
    const rows = await this.all("Employee.json", "Employee", { load_relations: JSON.stringify(["Contact"]) });
    return rows.map((e) => {
      const mail = asArray(e.Contact?.Emails?.ContactEmail)[0] as any;
      return { id: String(e.employeeID), firstName: String(e.firstName ?? ""), lastName: String(e.lastName ?? ""), email: mail?.address ? String(mail.address).trim().toLowerCase() : null, archived: e.archived === "true" };
    });
  }

  private shapeSale(s: any): LsSale {
    const lines: LsSaleLine[] = asArray(s.SaleLines?.SaleLine).map((l: any) => ({
      itemId: String(l.itemID),
      serial: null,   // filled from Serialized below
      description: l.Item?.description ?? "",
      unitPriceCents: cents(l.unitPrice),
      quantity: Number(l.unitQuantity ?? 1),
    }));
    const c = s.Customer;
    return {
      saleId: String(s.saleID),
      shopId: String(s.shopID),
      completed: s.completed === "true",
      voided: s.voided === "true",
      completedAt: s.completeTime ?? null,
      employeeId: s.employeeID ? String(s.employeeID) : null,
      customer: c ? { id: String(c.customerID), name: `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim() || c.company || "", email: null, phone: null } : null,
      subtotalCents: cents(s.calcSubtotal) - cents(s.calcDiscount),
      discountCents: cents(s.calcDiscount),
      taxCents: cents(s.calcTax1) + cents(s.calcTax2),
      totalCents: cents(s.calcTotal),
      lines,
      payments: asArray(s.SalePayments?.SalePayment).filter((p: any) => p.archived !== "true").map((p: any) => ({
        id: String(p.salePaymentID), amountCents: cents(p.amount), type: p.PaymentType?.name ?? "", at: p.createTime ?? "",
      })),
    };
  }

  async getSale(saleId: string) {
    const data = await this.get(`Sale/${encodeURIComponent(saleId)}.json`, { load_relations: JSON.stringify(["SaleLines", "SaleLines.Item", "SalePayments", "SalePayments.PaymentType", "Customer"]) });
    if (!data.Sale) return null;
    const sale = this.shapeSale(data.Sale);
    const serials = asArray((await this.get("Serialized.json", { saleLineID: `IN,[${asArray(data.Sale.SaleLines?.SaleLine).map((l: any) => l.saleLineID).join(",")}]` })).Serialized);
    for (const sr of serials as any[]) {
      const line = sale.lines.find((l) => l.itemId === String(sr.itemID));
      if (line) line.serial = sr.serial;
    }
    return sale;
  }

  async findSaleBySerial(serial: string) {
    const data = await this.get("Serialized.json", { serial });
    const hit = asArray(data.Serialized).find((s: any) => s.saleLineID && s.saleLineID !== "0") as any;
    if (!hit) return null;
    const line = await this.get(`SaleLine/${hit.saleLineID}.json`);
    return line.SaleLine?.saleID ? this.getSale(String(line.SaleLine.saleID)) : null;
  }

  async findItemBySerial(serial: string) {
    const data = await this.get("Serialized.json", { serial, load_relations: JSON.stringify(["Item"]) });
    const hit = asArray(data.Serialized)[0] as any;
    return hit ? { itemId: String(hit.itemID), description: hit.Item?.description ?? "" } : null;
  }
}
