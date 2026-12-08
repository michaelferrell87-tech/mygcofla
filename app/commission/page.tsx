import { and, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { getDb } from "@/db/client";
import { commissionLines, people } from "@/db/schema";
import { currentActor, seesCommission } from "@/lib/auth";
import { canApproveCommission } from "@/lib/commission";
import { describeTerms, pendingPlans } from "@/lib/commissionPlan";
import { dollars } from "@/lib/util";
import { commissionApproveAction, planDecideAction } from "../actions";

// The approver's page: plans waiting for a yes, and commission ready for this Wednesday's pay.
export default async function CommissionPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor) return <p><a href="/signin">Sign in</a> first.</p>;
  if (!seesCommission(actor)) return <p>Commission is for owners and the commission approver. <Link href="/commission/mine">Your own plan</Link>.</p>;
  const approver = canApproveCommission(actor);
  const plans = await pendingPlans(db);
  const lines = await db.select().from(commissionLines).where(inArray(commissionLines.state, ["ready", "approved"]));
  const who = lines.length ? await db.select().from(people).where(inArray(people.id, [...new Set(lines.map((l) => l.personId))])) : [];
  const name = (id: string) => who.find((p) => p.id === id)?.name ?? id;
  const ready = lines.filter((l) => l.state === "ready");
  return (
    <>
      <h1>Commission</h1>
      {msg && <p className="note">{msg}</p>}
      <p><Link href="/commission/mine">Your own plan</Link></p>
      <h2>Plans waiting for approval</h2>
      {plans.length === 0 && <p className="muted">None.</p>}
      {plans.map((p) => (
        <div className="card" key={p.id}>
          <p><b>{p.person?.name ?? p.personId}</b> ({p.person?.role}): {describeTerms(p.terms)}{p.terms.note ? `. Note: ${p.terms.note}` : ""}</p>
          {approver && p.personId !== actor.id && (
            <form action={planDecideAction}>
              <input type="hidden" name="id" value={p.id} />
              <button name="decision" value="approved">Approve</button>{" "}
              <input name="note" placeholder="What needs to change" /> <button className="quiet" name="decision" value="sent_back">Send back</button>
            </form>
          )}
        </div>
      ))}
      <h2>Ready to approve</h2>
      {ready.length === 0 && <p className="muted">Nothing ready. Lines show here once the sale's money is confirmed.</p>}
      {ready.length > 0 && (
        <form action={commissionApproveAction}>
          <table>
            <thead><tr><th></th><th>Who</th><th>Amount</th><th>How</th><th>Pay Wednesday</th></tr></thead>
            <tbody>{ready.map((l) => (
              <tr key={l.id}><td>{approver && l.personId !== actor.id && <input type="checkbox" name="id" value={l.id} defaultChecked />}</td><td>{name(l.personId)}</td><td>{dollars(l.amountCents)}</td><td>{l.rule}</td><td>{l.week}</td></tr>
            ))}</tbody>
          </table>
          {approver && <p><button>Approve the ticked lines</button></p>}
        </form>
      )}
      <h2>Approved, not paid</h2>
      {lines.filter((l) => l.state === "approved").map((l) => <p key={l.id}>{name(l.personId)}: {dollars(l.amountCents)}, Wednesday {l.week}</p>)}
    </>
  );
}
