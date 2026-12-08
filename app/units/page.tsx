import Link from "next/link";
import { asc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { units, stores } from "@/db/schema";
import { currentActor, seesMoney } from "@/lib/auth";
import { UNIT_STATE_LABEL } from "@/lib/status";
import { dollars } from "@/lib/util";

export default async function Units({ searchParams }: { searchParams: Promise<{ store?: string; q?: string }> }) {
  const { store, q } = await searchParams;
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor) return <p><a href="/signin">Sign in</a> first.</p>;
  const all = await db.select().from(units).orderBy(asc(units.serial));
  const storeList = await db.select().from(stores);
  const shown = all.filter((u) => (!store || u.storeId === store) && (!q || `${u.serial} ${u.model} ${u.make}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <h1>Carts</h1>
      <form className="card noprint">
        <select name="store" defaultValue={store ?? ""}><option value="">All stores</option>{storeList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>{" "}
        <input name="q" placeholder="Serial or model" defaultValue={q ?? ""} />{" "}
        <button>Find</button>
      </form>
      <table>
        <thead><tr><th>Serial</th><th>Cart</th><th>Store</th><th>State</th>{seesMoney(actor) && <th>Price</th>}</tr></thead>
        <tbody>
          {shown.map((u) => (
            <tr key={u.id}>
              <td><Link href={`/units/${u.id}`}>{u.serial}</Link></td>
              <td>{u.modelYear ?? ""} {u.make} {u.model}{u.color ? `, ${u.color}` : ""}</td>
              <td>{storeList.find((s) => s.id === u.storeId)?.name}</td>
              <td>{UNIT_STATE_LABEL[u.state] ?? u.state}</td>
              {seesMoney(actor) && <td>{u.priceCents ? dollars(u.priceCents) : <span className="tone-amber">No price</span>}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
