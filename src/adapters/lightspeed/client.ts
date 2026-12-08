// The real Lightspeed Retail (R-Series) reader: one company connection, on the server only.
// Ported in spirit from MySSP's lib/ls/http.js (itself cloned from GCOFLA's own client in
// WORK-DESK-CRM): one token renewal at a time, and a pause when the request bucket is over 80%.
//
// PHASE 0 SEAM: the resource names below follow Lightspeed's R-Series API (Sale, SaleLine,
// Serialized, Item) and must be confirmed against GCOFLA's account before Mark sold uses them:
// that the four stores are four shops in one account, and that carts are serialized items.
// Until LIGHTSPEED_* is set, the app uses the fake reader.

import type { LightspeedReader, LsSale, LsSaleLine } from "./types";
import { NotConnectedError, RefusedError } from "../errors";

const API = "https://api.lightspeedapp.com/API/V3/";
const TOKEN_URL = "https://cloud.lightspeedapp.com/auth/oauth/token";
const asArray = <T,>(v: T | T[] | null | undefined): T[] => (v ? (Array.isArray(v) ? v : [v]) : []);
const cents = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function bucketPause(level: string | null, drip: string | null): number {
  const [used, size] = String(level || "").split("/").map(Number);
  const rate = Number(drip) > 0 ? Number(drip) : 1;
  if (!(used && size && used > 0 && size > 0) || used <= size * 0.8) return 0;
  return Math.ceil(((used - size * 0.6) / rate) * 1000);
}

export class LightspeedClient implements LightspeedReader {
  readonly name = "lightspeed";
  private token: { value: string; until: number } | null = null;
  private refreshing: Promise<string> | null = null;
  private roomAt = 0;

  constructor(private cfg = {
    clientId: process.env.LIGHTSPEED_CLIENT_ID ?? "",
    clientSecret: process.env.LIGHTSPEED_CLIENT_SECRET ?? "",
    accountId: process.env.LIGHTSPEED_ACCOUNT_ID ?? "",
    refreshToken: process.env.LIGHTSPEED_REFRESH_TOKEN ?? "",
  }) {}

  static configured() {
    return Boolean(process.env.LIGHTSPEED_CLIENT_ID && process.env.LIGHTSPEED_ACCOUNT_ID && process.env.LIGHTSPEED_REFRESH_TOKEN);
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.until - Date.now() > 60_000) return this.token.value;
    this.refreshing ??= this.renew().finally(() => { this.refreshing = null; });
    return this.refreshing;
  }

  private async renew(): Promise<string> {
    if (!this.cfg.refreshToken) throw new NotConnectedError("lightspeed", "Lightspeed isn't connected yet.");
    const r = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: this.cfg.refreshToken, client_id: this.cfg.clientId, client_secret: this.cfg.clientSecret }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok) throw new RefusedError("lightspeed", `Lightspeed sign-in renewal failed (${r.status}). Reconnect Lightspeed.`, r.status);
    const data = (await r.json()) as { access_token: string; expires_in?: number; refresh_token?: string };
    if (data.refresh_token) this.cfg.refreshToken = data.refresh_token;   // phase 0: store it sealed, as MySSP does
    this.token = { value: data.access_token, until: Date.now() + Number(data.expires_in ?? 3600) * 1000 };
    return data.access_token;
  }

  private async get(path: string, query: Record<string, string> = {}): Promise<any> {
    if (this.roomAt > Date.now()) await sleep(Math.min(20_000, this.roomAt - Date.now()));
    const url = new URL(`Account/${this.cfg.accountId}/${path}`, API);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await fetch(url, { headers: { Authorization: `Bearer ${await this.accessToken()}`, Accept: "application/json" }, signal: AbortSignal.timeout(25_000) });
      const pause = bucketPause(r.headers.get("x-ls-api-bucket-level"), r.headers.get("x-ls-api-drip-rate"));
      if (pause) this.roomAt = Date.now() + pause;
      if (r.status === 429) { await sleep(Math.max(pause, 2000)); continue; }
      if (r.status === 401 && attempt === 0) { this.token = null; continue; }
      if (!r.ok) throw new RefusedError("lightspeed", `Lightspeed answered ${r.status} on ${path}`, r.status);
      return r.json();
    }
    throw new RefusedError("lightspeed", "Lightspeed stayed busy. Try again in a minute.", 429);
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
