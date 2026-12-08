// Commission plans, one per person who sells. Dec 8 (Michael): each salesperson and manager enters
// their own structure the first time they sign in; it counts once the commission approver approves
// it. GP tiers: the highest tier whose "from" the GP reaches decides, as a flat amount or a percent.

import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { auditEvents, commissionPlans, people } from "@/db/schema";
import { newId } from "./util";

export type Tier = { fromGpCents: number; flatCents: number | null; percent: number | null };
export type PlanTerms = { tiers: Tier[]; batteryAddOnCents: number | null; note?: string };

// Who is asked for a plan at sign-in. Owners can still enter one by choice.
export const PLAN_ROLES = ["sales", "manager"];
export const asksForPlan = (role: string) => PLAN_ROLES.includes(role);

export function checkTerms(t: PlanTerms): string | null {
  if (!t.tiers.length) return "Add at least one tier.";
  if (t.tiers[0]!.fromGpCents !== 0) return "The first tier has to start at $0 GP.";
  for (let i = 0; i < t.tiers.length; i++) {
    const x = t.tiers[i]!;
    if ((x.flatCents == null) === (x.percent == null)) return `Tier ${i + 1}: give a flat amount or a percent, not both.`;
    if (x.percent != null && (x.percent <= 0 || x.percent > 100)) return `Tier ${i + 1}: the percent has to be between 0 and 100.`;
    if (x.flatCents != null && x.flatCents < 0) return `Tier ${i + 1}: the flat amount can't be negative.`;
    if (i > 0 && x.fromGpCents <= t.tiers[i - 1]!.fromGpCents) return `Tier ${i + 1} has to start above tier ${i}.`;
  }
  if (t.batteryAddOnCents != null && t.batteryAddOnCents < 0) return "The battery add-on can't be negative.";
  return null;
}

export function tierFor(t: PlanTerms, gpCents: number): Tier {
  return [...t.tiers].reverse().find((x) => gpCents >= x.fromGpCents) ?? t.tiers[0]!;
}

export async function submitPlan(db: Db, personId: string, terms: PlanTerms) {
  const bad = checkTerms(terms);
  if (bad) return { ok: false as const, message: bad };
  await db.update(commissionPlans).set({ state: "replaced" }).where(and(eq(commissionPlans.personId, personId), eq(commissionPlans.state, "pending")));
  const [row] = await db.insert(commissionPlans).values({ id: newId("plan"), personId, terms, state: "pending" }).returning();
  await db.insert(auditEvents).values({ actor: personId, subject: `person:${personId}`, action: "commission_plan_submitted", after: terms });
  return { ok: true as const, plan: row! };
}

export async function decidePlan(db: Db, planId: string, by: { id: string; role: string; duties: string[] }, decision: "approved" | "sent_back", note?: string) {
  if (!(by.role === "owner" || by.duties.includes("approves_commission"))) return { ok: false as const, message: "Only the commission approver or an owner decides plans." };
  const [p] = await db.select().from(commissionPlans).where(eq(commissionPlans.id, planId));
  if (!p || p.state !== "pending") return { ok: false as const, message: "That plan isn't waiting on a decision." };
  if (p.personId === by.id) return { ok: false as const, message: "Someone else has to approve your own plan." };
  if (decision === "sent_back" && !note?.trim()) return { ok: false as const, message: "Say what needs to change." };
  if (decision === "approved") await db.update(commissionPlans).set({ state: "replaced" }).where(and(eq(commissionPlans.personId, p.personId), eq(commissionPlans.state, "approved")));
  await db.update(commissionPlans).set({ state: decision, decidedBy: by.id, decidedAt: new Date(), decisionNote: note?.trim() || null }).where(eq(commissionPlans.id, p.id));
  await db.insert(auditEvents).values({ actor: by.id, subject: `person:${p.personId}`, action: `commission_plan_${decision}`, after: { planId: p.id, note } });
  return { ok: true as const };
}

export async function approvedPlan(db: Db, personId: string): Promise<PlanTerms | null> {
  const [p] = await db.select().from(commissionPlans).where(and(eq(commissionPlans.personId, personId), eq(commissionPlans.state, "approved")));
  return p ? (p.terms as PlanTerms) : null;
}

export async function planStatus(db: Db, personId: string) {
  const rows = await db.select().from(commissionPlans).where(and(eq(commissionPlans.personId, personId), inArray(commissionPlans.state, ["pending", "approved", "sent_back"])));
  const latest = rows.sort((a, b) => +b.created - +a.created);
  return { approved: rows.find((r) => r.state === "approved") ?? null, pending: rows.find((r) => r.state === "pending") ?? null, sentBack: latest[0]?.state === "sent_back" ? latest[0] : null };
}

// A seller with no plan at all (none approved, none waiting) is sent to enter one at sign-in.
export async function needsPlan(db: Db, a: { id: string; role: string }) {
  if (!asksForPlan(a.role)) return false;
  const s = await planStatus(db, a.id);
  return !s.approved && !s.pending;
}

export async function pendingPlans(db: Db) {
  const rows = await db.select().from(commissionPlans).where(eq(commissionPlans.state, "pending"));
  const who = rows.length ? await db.select().from(people).where(inArray(people.id, rows.map((r) => r.personId))) : [];
  return rows.map((r) => ({ ...r, terms: r.terms as PlanTerms, person: who.find((p) => p.id === r.personId) }));
}

export function describeTerms(t: PlanTerms): string {
  const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  const tiers = t.tiers.map((x, i) => {
    const to = t.tiers[i + 1] ? `up to ${money(t.tiers[i + 1]!.fromGpCents)}` : "and up";
    const pays = x.flatCents != null ? `${money(x.flatCents)} flat` : `${x.percent}% of GP`;
    return `GP ${money(x.fromGpCents)} ${to}: ${pays}`;
  });
  return [...tiers, t.batteryAddOnCents != null ? `battery add-on ${money(t.batteryAddOnCents)}` : "no battery add-on"].join("; ");
}
