// Exception lists, not checklists (SSP's stuck / stale / mismatch lists): what needs a person now.

import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import type { Db } from "@/db/client";
import { units, deals, dealUnits, deqEntries, listings, commissionLines, floorplanLines, warrantyRegistrations, journal } from "@/db/schema";
import { floorView } from "./floorplan";
import { DEFAULT_RULES } from "./rules";
import { todayCentral } from "./util";

export type ExceptionItem = { kind: string; title: string; detail: string; unitId?: string; tone: "red" | "amber" };

export async function exceptions(db: Db, storeId?: string): Promise<ExceptionItem[]> {
  const today = todayCentral();
  const out: ExceptionItem[] = [];
  const inStore = <T extends { storeId: string }>(r: T) => !storeId || r.storeId === storeId;
  const allUnits = (await db.select().from(units)).filter(inStore);
  const byId = new Map(allUnits.map((u) => [u.id, u]));
  const label = (id: string) => { const u = byId.get(id); return u ? `${u.make} ${u.model} ${u.serial}` : id; };

  // Sold carts with no DEQ row
  const soldIds = allUnits.filter((u) => u.state === "sold").map((u) => u.id);
  if (soldIds.length) {
    const have = new Set((await db.select({ u: deqEntries.unitId }).from(deqEntries).where(inArray(deqEntries.unitId, soldIds))).map((r) => r.u));
    for (const id of soldIds) if (!have.has(id)) out.push({ kind: "deq_missing", title: "Sold, no DEQ row", detail: label(id), unitId: id, tone: "red" });
  }
  // Still on the website after a confirmed sale
  const live = await db.select().from(listings).where(eq(listings.state, "live"));
  for (const l of live) {
    const u = byId.get(l.unitId);
    if (!u || u.state !== "sold") continue;
    const [du] = await db.select().from(dealUnits).where(eq(dealUnits.unitId, u.id));
    const [d] = du ? await db.select().from(deals).where(eq(deals.id, du.dealId)) : [];
    if (d?.confirmedAt) out.push({ kind: "listed_after_sale", title: "Still on the website after the sale", detail: `${label(u.id)}${l.lastError ? `: ${l.lastError}` : ""}`, unitId: u.id, tone: "red" });
  }
  // Commission with no rule
  for (const c of await db.select().from(commissionLines).where(eq(commissionLines.state, "needs_rule"))) {
    const [du] = await db.select().from(dealUnits).where(eq(dealUnits.dealId, c.dealId));
    if (du && byId.has(du.unitId)) out.push({ kind: "commission_rule", title: "Commission needs a rule", detail: `${label(du.unitId)}: ${c.rule}`, unitId: du.unitId, tone: "amber" });
  }
  // Floor plan: payoff not cleared, curtailment past term or close
  for (const f of (await db.select().from(floorplanLines)).filter(inStore)) {
    if (f.payoffState === "due" || f.payoffState === "sent_to_bank") {
      out.push({ kind: "payoff", title: f.payoffState === "due" ? "Floor plan payoff due" : "Payoff sent, not cleared", detail: label(f.unitId), unitId: f.unitId, tone: f.payoffState === "due" ? "red" : "amber" });
      continue;
    }
    if (f.payoffState !== "none") continue;
    const v = floorView({ floorDate: f.floorDate, interestStart: f.interestStart, curtailments: f.curtailments }, today, DEFAULT_RULES.floorplanWarnDays);
    if (v.pastTerm) out.push({ kind: "floor_past_term", title: "Floor plan past term", detail: `${label(f.unitId)}: curtailment was due ${v.nextCurtailment?.due}`, unitId: f.unitId, tone: "red" });
    else if (v.warn) out.push({ kind: "floor_curtailment", title: "Curtailment coming", detail: `${label(f.unitId)}: due in ${v.daysToNextCurtailment} days`, unitId: f.unitId, tone: "amber" });
  }
  // Warranty not registered
  for (const w of await db.select().from(warrantyRegistrations).where(isNull(warrantyRegistrations.registeredAt))) {
    if (!byId.has(w.unitId)) continue;
    out.push({ kind: "warranty_open", title: `${w.make} warranty not registered`, detail: `${label(w.unitId)}${w.deadline ? `, due by ${w.deadline}` : ""}`, unitId: w.unitId, tone: w.deadline && w.deadline <= today ? "red" : "amber" });
  }
  // In stock without a price
  for (const u of allUnits) if (u.state === "in_stock" && !u.priceCents) out.push({ kind: "unpriced", title: "In stock, no price", detail: label(u.id), unitId: u.id, tone: "amber" });
  // Outside steps that ended unclear or refused
  for (const j of await db.select().from(journal).where(and(inArray(journal.state, ["uncertain", "failed"]), ne(journal.system, "mygcofla")))) {
    const uid = j.subject?.startsWith("unit:") ? j.subject.slice(5) : undefined;
    if (uid && !byId.has(uid)) continue;
    out.push({ kind: "step_unclear", title: j.state === "uncertain" ? "Outside step unclear: check before retrying" : "Outside step refused", detail: `${j.action}${uid ? ` (${label(uid)})` : ""}: ${j.error ?? ""}`, unitId: uid, tone: "red" });
  }
  return out.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === "red" ? -1 : 1));
}
