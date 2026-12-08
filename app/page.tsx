import Link from "next/link";
import { getDb } from "@/db/client";
import { exceptions } from "@/lib/exceptions";
import { currentActor } from "@/lib/auth";
import { adapters } from "@/adapters";

export default async function Home() {
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor) return <p>Sign in to see MyGCOFLA. (Microsoft sign-in comes once the company app registration is set up.)</p>;
  const list = await exceptions(db);
  const a = adapters();
  return (
    <>
      <h1>What needs someone</h1>
      {list.length === 0 && <p className="card">Nothing waiting. Every sold cart is closed out.</p>}
      {list.length > 0 && (
        <table>
          <thead><tr><th>What</th><th>Cart</th></tr></thead>
          <tbody>
            {list.map((e, i) => (
              <tr key={i}>
                <td className={`tone-${e.tone}`}>{e.title}</td>
                <td>{e.unitId ? <Link href={`/units/${e.unitId}`}>{e.detail}</Link> : e.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <h2>Connections</h2>
      <p className="muted">Lightspeed: {a.lightspeed.name} · Website: {a.website.name} · DEQ workbook: {a.deqWorkbook.name}</p>
    </>
  );
}
