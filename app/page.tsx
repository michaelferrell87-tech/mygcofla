import Link from "next/link";
import { getDb } from "@/db/client";
import { stores } from "@/db/schema";
import { exceptions } from "@/lib/exceptions";
import { redirect } from "next/navigation";
import { currentActor, seesCommission, seesMoney } from "@/lib/auth";
import { needsPlan } from "@/lib/commissionPlan";
import { DUTY_FOR_KIND, holdersByDuty } from "@/lib/duties";
import { adapters } from "@/adapters";
import { connections } from "@/lib/connections";
import { connectionLine } from "@/lib/connectionCopy";
import { setupItems, setupWho } from "@/lib/setupItems";

export default async function Home() {
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor) return <p><a href="/signin">Sign in</a> to see MyGCOFLA.</p>;
  // Salespeople and managers enter their commission plan the first time they sign in.
  if (await needsPlan(db, actor)) redirect("/commission/mine");
  const MONEY = ["commission_rule", "commission_plan", "commission_ready", "payoff", "floor_curtailment", "floor_past_term", "unpriced", "payment_unconfirmed"];
  const found = (await exceptions(db)).filter((e) => (!e.kind.startsWith("commission") || seesCommission(actor)) && (!MONEY.includes(e.kind) || seesMoney(actor)));
  const conn = await connections(db, adapters());
  // Owners also get the setup still to finish (src/lib/setupItems.ts); red stays above amber.
  const setup = setupItems(conn, await db.select({ name: stores.name, lightspeedShopId: stores.lightspeedShopId }).from(stores), actor.role);
  const list = [...setup, ...found].sort((a, b) => (a.tone === b.tone ? 0 : a.tone === "red" ? -1 : 1));
  const holders = await holdersByDuty(db);
  const forWho = (kind: string) => { const d = DUTY_FOR_KIND[kind]; return setupWho(kind) ?? (d && holders[d]?.length ? holders[d]!.join(", ") : ""); };
  const line = connectionLine(conn, actor.role);
  return (
    <>
      <h1>What needs someone</h1>
      {list.length === 0 && <p className="card">Nothing waiting. Every sold cart is closed out.</p>}
      {list.length > 0 && (
        <table>
          <thead><tr><th>What</th><th>Cart</th><th>Who</th></tr></thead>
          <tbody>
            {list.map((e, i) => (
              <tr key={i}>
                <td className={`tone-${e.tone}`}>{e.title}</td>
                <td>{e.href ? <Link href={e.href}>{e.detail}</Link> : e.unitId ? <Link href={`/units/${e.unitId}`}>{e.detail}</Link> : e.kind.startsWith("commission_") && e.kind !== "commission_rule" ? <Link href="/commission">{e.detail}</Link> : e.detail}</td>
                <td className="muted">{forWho(e.kind)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {line && (
        <>
          <h2>Connections</h2>
          <p className="muted">{line.map((p, i) => (typeof p === "string" ? p : <Link key={i} href={p.href}>{p.text}</Link>))}</p>
        </>
      )}
    </>
  );
}
