// A Lightspeed that lives in memory, for laptops, previews and tests (MySSP's fakes pattern).
import type { LightspeedReader, LsSale } from "./types";
import { serialKey } from "@/lib/util";

export class FakeLightspeed implements LightspeedReader {
  readonly name = "fake";
  sales = new Map<string, LsSale>();
  items = new Map<string, { itemId: string; description: string }>();

  addSale(s: LsSale) { this.sales.set(s.saleId, structuredClone(s)); return this; }
  addItem(serial: string, itemId: string, description: string) { this.items.set(serialKey(serial), { itemId, description }); return this; }
  pay(saleId: string, id: string, amountCents: number, type = "Cash") {
    const s = this.sales.get(saleId);
    if (!s) throw new Error(`no sale ${saleId}`);
    s.payments.push({ id, amountCents, type, at: new Date().toISOString() });
  }

  async findSaleBySerial(serial: string) {
    const key = serialKey(serial);
    const hits = [...this.sales.values()].filter((s) => !s.voided && s.lines.some((l) => l.serial && serialKey(l.serial) === key));
    hits.sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
    return hits[0] ? structuredClone(hits[0]) : null;
  }
  async getSale(saleId: string) { const s = this.sales.get(saleId); return s ? structuredClone(s) : null; }
  async findItemBySerial(serial: string) { return this.items.get(serialKey(serial)) ?? null; }
}
