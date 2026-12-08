// Intake: a vendor invoice becomes units at the receiving store. Phase 1 takes the invoice by upload
// (reading it straight from the mailbox waits for the email phase). Lines come in as rows; reading
// the PDF itself is a seam (parseInvoicePdf) so a parser per vendor can be added without changing this.
//
// Rules (inventory-intake-workflow): cost is invoice base plus prep, counted once; duplicates and
// serial typos are caught at the door; nothing is merged silently.

import { eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { intakes, units, type IntakeLine } from "@/db/schema";
import type { Adapters } from "@/adapters";
import { rulesFor } from "./rules";
import { ensureQr } from "./owner";
import { newId, serialKey, toCents } from "./util";

export type IntakeProblem = { row: number; serial: string; message: string };

// "serial,make,model,year,color,seats,power,cost" per line; a header line is skipped. Lines pasted
// from a spreadsheet come tab-separated, and a cost like $11,500.00 keeps its comma (cost is last).
export function parseIntakeRows(text: string): { lines: IntakeLine[]; problems: IntakeProblem[] } {
  const lines: IntakeLine[] = [];
  const problems: IntakeProblem[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((raw, i) => {
    const row = i + 1;
    if (!raw.trim() || /^serial\b/i.test(raw.trim())) return;
    const parts = (raw.includes("\t") ? raw.split("\t") : raw.split(",")).map((s) => s.trim());
    const [serial = "", make = "", model = "", year = "", color = "", seats = "", power = ""] = parts;
    const cost = parts.slice(7).join("");
    if (!/^[A-Z0-9-]{6,}$/i.test(serial)) { problems.push({ row, serial, message: "Serial looks wrong (letters and digits, at least 6)." }); return; }
    if (seen.has(serialKey(serial))) { problems.push({ row, serial, message: "Same serial twice on this invoice." }); return; }
    if (!make || !model) { problems.push({ row, serial, message: "Make and model are needed." }); return; }
    let costCents: number;
    try { costCents = toCents(cost); } catch { problems.push({ row, serial, message: `Cost "${cost}" isn't an amount.` }); return; }
    seen.add(serialKey(serial));
    lines.push({ serial: serial.toUpperCase(), make, model, modelYear: year ? Number(year) : null, color: color || null, seats: seats ? Number(seats) : null, power: power || null, costCents });
  });
  return { lines, problems };
}

// OPEN SEAM: per-vendor PDF readers (Club Car, HuntVe invoices). Until then staff paste the lines.
export async function parseInvoicePdf(_pdf: Uint8Array, _vendor: string): Promise<IntakeLine[] | null> {
  return null;
}

export async function receiveIntake(db: Db, a: Adapters, input: { storeId: string; vendor: string; invoiceNumber: string; invoiceDate?: string; lines: IntakeLine[]; by: string }) {
  const rules = await rulesFor(db, input.storeId);
  const existing = input.lines.length
    ? await db.select({ serial: units.serial }).from(units).where(inArray(units.serial, input.lines.map((l) => l.serial)))
    : [];
  const dupes = new Set(existing.map((e) => serialKey(e.serial)));
  const problems: IntakeProblem[] = [];
  const created: { unitId: string; serial: string; qr: string; lightspeedItemId: string | null }[] = [];

  const [dupInvoice] = await db.select().from(intakes).where(eq(intakes.invoiceNumber, input.invoiceNumber));
  if (dupInvoice && dupInvoice.vendor === input.vendor) return { intakeId: dupInvoice.id, created, problems: [{ row: 0, serial: "", message: `Invoice ${input.invoiceNumber} from ${input.vendor} was already received.` }] };

  const intakeId = newId("int");
  await db.insert(intakes).values({ id: intakeId, storeId: input.storeId, vendor: input.vendor, invoiceNumber: input.invoiceNumber, invoiceDate: input.invoiceDate ?? null, lines: input.lines, createdBy: input.by });

  for (const [i, l] of input.lines.entries()) {
    if (dupes.has(serialKey(l.serial))) { problems.push({ row: i + 1, serial: l.serial, message: "Already in MyGCOFLA. Check for a typo or a second invoice." }); continue; }
    let item: { itemId: string } | null = null;
    try { item = await a.lightspeed.findItemBySerial(l.serial); } catch { /* matched later by the sync */ }
    const unitId = newId("unit");
    const isLsv = /lsv/i.test(l.model);
    await db.insert(units).values({
      id: unitId, serial: l.serial, storeId: input.storeId, make: l.make, model: l.model, modelYear: l.modelYear ?? null,
      seats: l.seats ?? null, power: l.power ?? null, color: l.color ?? null, isLsv, costCents: l.costCents,
      prepCents: rules.prepCents, lightspeedItemId: item?.itemId ?? null, intakeId,
    });
    const qr = await ensureQr(db, unitId);
    created.push({ unitId, serial: l.serial, qr, lightspeedItemId: item?.itemId ?? null });
    if (!item) problems.push({ row: i + 1, serial: l.serial, message: "Not found in Lightspeed yet. Receive it there, or check the serial." });
  }
  return { intakeId, created, problems };
}
