// The Stores table on the Lightspeed screen: each store's Lightspeed shop, and a way to change it.
// With the live shop list an owner picks the shop; when Lightspeed won't give the list (403) the
// owner types the number instead. The server action checks the owner and the shop again.

import type { LsShop } from "@/adapters/lightspeed/client";
import { SAY, type Screen, type StoreLink } from "@/lib/lightspeedSync";
import { setStoreShopAction } from "./actions";

// Why there's no Change column right now.
const NO_CHANGE: Partial<Record<Screen, string>> = {
  demo: "The demo has no Lightspeed shop list to pick from.",
  expired: "Connect Lightspeed again to pick each store's shop.",
  unopenable: "Connect Lightspeed again to pick each store's shop.",
  "no answer": "Pick each store's shop once Lightspeed answers.",
};

export function StoreLinks({ stores, shops, screen }: { stores: StoreLink[]; shops: LsShop[] | null; screen: Screen }) {
  const typed = screen === "shops refused";
  const change = Boolean(shops) || typed;
  return (
    <>
      <h2>Stores</h2>
      {typed && <p className="note">{SAY.shopsRefused}</p>}
      <table>
        <thead><tr><th>Store</th><th>Lightspeed shop</th>{change && <th>Change</th>}</tr></thead>
        <tbody>{stores.map((s) => (
          <tr key={s.id}>
            <td>{s.name}</td>
            <td><Shop id={s.shopId} shops={shops} /></td>
            {change && <td>{shops ? <PickShop store={s} shops={shops} /> : <TypeShop store={s} />}</td>}
          </tr>
        ))}</tbody>
      </table>
      {!change && <p className="muted">{NO_CHANGE[screen] ?? "Connect Lightspeed to pick each store's shop."}</p>}
    </>
  );
}

function Shop({ id, shops }: { id: string | null; shops: LsShop[] | null }) {
  if (!id) return <span className="tone-amber">not linked yet</span>;
  if (!shops) return <>#{id}</>;
  const s = shops.find((x) => x.id === id);
  if (!s) return <>#{id} <span className="tone-amber">(not in Lightspeed's list)</span></>;
  return <>{s.name} (#{s.id}){s.archived && <span className="tone-amber"> (archived in Lightspeed)</span>}</>;
}

function PickShop({ store, shops }: { store: StoreLink; shops: LsShop[] }) {
  const open = shops.filter((s) => !s.archived);
  const other = store.shopId && !open.some((s) => s.id === store.shopId) ? store.shopId : null;   // keeps the select honest
  return (
    <form action={setStoreShopAction}>
      <input type="hidden" name="storeId" value={store.id} />
      <select name="shopId" defaultValue={store.shopId ?? ""} aria-label={`Lightspeed shop for ${store.name}`}>
        <option value="">Not linked</option>
        {other && <option value={other}>#{other} (linked now)</option>}
        {open.map((s) => <option key={s.id} value={s.id}>{s.name} (#{s.id})</option>)}
      </select>{" "}
      <button className="quiet">Save</button>
    </form>
  );
}

function TypeShop({ store }: { store: StoreLink }) {
  return (
    <form action={setStoreShopAction}>
      <input type="hidden" name="storeId" value={store.id} />
      <input name="shopId" defaultValue={store.shopId ?? ""} inputMode="numeric" pattern="[0-9]*" size={6} placeholder="Shop no." aria-label={`Lightspeed shop number for ${store.name}`} />{" "}
      <button className="quiet">Save</button>
    </form>
  );
}
