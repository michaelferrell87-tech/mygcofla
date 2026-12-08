import { getDb } from "@/db/client";
import { currentActor } from "@/lib/auth";
import { asksForPlan, describeTerms, planStatus, type PlanTerms } from "@/lib/commissionPlan";
import { planSubmitAction } from "../../actions";

// Each salesperson and manager enters their own commission structure once. It counts only after
// the commission approver approves it.
export default async function MyPlan({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor) return <p><a href="/signin">Sign in</a> first.</p>;
  const s = await planStatus(db, actor.id);
  const shown = (s.pending ?? s.approved)?.terms as PlanTerms | undefined;
  const rows = [0, 1, 2, 3].map((i) => shown?.tiers[i]);
  const money = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2));
  return (
    <>
      <h1>Your commission plan</h1>
      {msg && <p className="note">{msg}</p>}
      {!asksForPlan(actor.role) && !s.approved && !s.pending && <p className="muted">Only salespeople and managers are asked for a plan. You can still enter one if you sell.</p>}
      {s.approved && <p className="card">Approved: {describeTerms(s.approved.terms as PlanTerms)}</p>}
      {s.pending && <p className="note">Waiting for approval: {describeTerms(s.pending.terms as PlanTerms)}</p>}
      {s.sentBack && <p className="note bad">Sent back: {s.sentBack.decisionNote}</p>}
      <form action={planSubmitAction} className="card">
        <p>Tell us how you're paid on a cart sale, by gross profit (sale before tax, less cost and prep). Each row starts at a GP amount and pays a flat amount or a percent of GP. Leave rows you don't need empty.</p>
        {rows.map((t, i) => (
          <div className="grid" key={i}>
            <label>GP from ${i === 0 ? " (starts at $0)" : ""}<input name={`from${i}`} defaultValue={i === 0 ? "0" : money(t?.fromGpCents)} readOnly={i === 0} /></label>
            <label>Flat amount $<input name={`flat${i}`} defaultValue={money(t?.flatCents)} /></label>
            <label>or percent of GP<input name={`pct${i}`} defaultValue={t?.percent ?? ""} inputMode="decimal" /></label>
          </div>
        ))}
        <div className="grid">
          <label>Battery add-on per sale $<input name="battery" defaultValue={money(shown?.batteryAddOnCents)} /></label>
          <label>Anything else the approver should know<input name="note" defaultValue={shown?.note ?? ""} /></label>
        </div>
        <p><button>{s.approved ? "Send a change for approval" : "Send for approval"}</button></p>
      </form>
    </>
  );
}
