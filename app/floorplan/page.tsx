import Link from "next/link";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { floorplanLines, units } from "@/db/schema";
import { currentActor, seesMoney } from "@/lib/auth";
import { floorView } from "@/lib/floorplan";
import { rulesFor } from "@/lib/rules";
import { dollars, todayCentral } from "@/lib/util";

// Every floored cart, the next curtailment first, and every payoff still owed after a sale.
export default async function Floorplan() {
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor) return <p><a href="/signin">Sign in</a> first.</p>;
  if (!seesMoney(actor)) return <p>Your role doesn't see the floor plan.</p>;
  const rows = await db.select({ f: floorplanLines, u: units }).from(floorplanLines).innerJoin(units, eq(units.id, floorplanLines.unitId));
  const today = todayCentral();
  const shown = await Promise.all(rows.map(async (r) => ({ ...r, v: floorView(r.f, today, (await rulesFor(db, r.f.storeId)).floorplanWarnDays) })));
  shown.sort((a, b) => (a.v.daysToNextCurtailment ?? 9999) - (b.v.daysToNextCurtailment ?? 9999));
  const owed = shown.filter((r) => r.f.payoffState === "due" || r.f.payoffState === "sent_to_bank");
  const total = shown.filter((r) => r.f.payoffState !== "cleared").reduce((s, r) => s + r.f.financedCents, 0);
  return (
    <>
      <h1>Floor plan</h1>
      <p>{shown.length} lines, {dollars(total)} financed and not paid off.</p>
      {owed.length > 0 && (
        <div className="card tone-amber">
          <h2>Payoffs owed on sold carts</h2>
          <ul>{owed.map((r) => <li key={r.f.id}><Link href={`/units/${r.u.id}`}>{r.u.serial}</Link>: {r.f.payoffState === "due" ? "due" : "sent to bank, not cleared"}</li>)}</ul>
        </div>
      )}
      <table>
        <thead><tr><th>Serial</th><th>Floor plan</th><th>Floored</th><th>Days</th><th>Financed</th><th>Next curtailment</th><th>Payoff</th></tr></thead>
        <tbody>
          {shown.map(({ f, u, v }) => (
            <tr key={f.id} className={v.pastTerm ? "tone-red" : v.warn ? "tone-amber" : ""}>
              <td><Link href={`/units/${u.id}`}>{u.serial}</Link></td><td>{f.lender}</td><td>{f.floorDate}</td><td>{v.daysOnFloor}</td><td>{dollars(f.financedCents)}</td>
              <td>{v.nextCurtailment ? `${dollars(v.nextCurtailment.amountCents)} on ${v.nextCurtailment.due}${v.pastTerm ? " (past due)" : ""}` : "None"}</td>
              <td>{f.payoffState === "none" ? "" : f.payoffState.replace(/_/g, " ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">Reading DLL's statement PDF in is an open seam: each new line read from a PDF waits for a person to confirm it.</p>
    </>
  );
}
