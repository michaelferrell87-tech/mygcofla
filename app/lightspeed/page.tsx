import { asc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { lsEmployees, people, stores } from "@/db/schema";
import { currentActor } from "@/lib/auth";
import { connectionStatus, scopes } from "@/lib/lightspeedConnect";
import { STORES } from "@/lib/lightspeedSync";
import { addStaffAction, readLightspeedAction } from "./actions";

// Owner screen: connect the company's Lightspeed account (read only), match the four stores to their
// Lightspeed shops, and add Lightspeed employees as staff with a role. Nothing here writes to Lightspeed.
export default async function LightspeedPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor) return <p><a href="/signin">Sign in</a> first.</p>;
  if (actor.role !== "owner") return <p>The Lightspeed screen is for owners.</p>;
  const conn = await connectionStatus(db);
  const clientSet = Boolean(process.env.LIGHTSPEED_CLIENT_ID && process.env.LIGHTSPEED_CLIENT_SECRET);
  const storeRows = await db.select().from(stores).orderBy(asc(stores.name));
  const employees = await db.select().from(lsEmployees).orderBy(asc(lsEmployees.lastName), asc(lsEmployees.firstName));
  const staff = await db.select({ id: people.id, name: people.name, role: people.role, lightspeedEmployeeId: people.lightspeedEmployeeId }).from(people);
  const linkedTo = (empId: string) => staff.find((p) => p.lightspeedEmployeeId === empId);
  return (
    <>
      <h1>Lightspeed</h1>
      {msg && <p className="note">{msg}</p>}
      <h2>Connection</h2>
      {conn
        ? <p>Connected to <b>{conn.accountName || `account ${conn.accountId}`}</b> (account {conn.accountId}) on {conn.connectedAt.toLocaleString("en-US", { timeZone: "America/Chicago" })}. Access: {conn.scope}.</p>
        : <p className="muted">Not connected yet.</p>}
      {!clientSet && <p className="note">The Lightspeed API client isn't set in Vercel yet (LIGHTSPEED_CLIENT_ID and LIGHTSPEED_CLIENT_SECRET). See docs/LIGHTSPEED.md.</p>}
      {clientSet && (
        <form action="/api/lightspeed/connect" method="post">
          <p><button>{conn ? "Connect again" : "Connect Lightspeed"}</button> <span className="muted">Read only: {scopes()}. Sign in to the Golf Cars of Louisiana account when Lightspeed asks.</span></p>
        </form>
      )}
      {conn && (
        <form action={readLightspeedAction}>
          <p><button>Read shops and employees from Lightspeed</button> <span className="muted">Reads only. Matches the stores by name and links staff by email.</span></p>
        </form>
      )}
      <h2>Stores</h2>
      <table>
        <thead><tr><th>Store</th><th>Lightspeed shop</th></tr></thead>
        <tbody>{storeRows.map((s) => <tr key={s.id}><td>{s.name}</td><td>{s.lightspeedShopId ?? <span className="muted">not matched yet</span>}</td></tr>)}</tbody>
      </table>
      <h2>Lightspeed employees</h2>
      {employees.length === 0 && <p className="muted">Not read yet.</p>}
      {employees.length > 0 && (
        <table>
          <thead><tr><th>Name</th><th>Email in Lightspeed</th><th>In MyGCOFLA</th></tr></thead>
          <tbody>{employees.filter((e) => !e.archived).map((e) => {
            const p = linkedTo(e.id);
            return (
              <tr key={e.id}>
                <td>{`${e.firstName} ${e.lastName}`.trim()} <span className="muted">#{e.id}</span></td>
                <td>{e.email ?? <span className="muted">none</span>}</td>
                <td>{p ? `${p.name} (${p.role})` : (
                  <form action={addStaffAction}>
                    <input type="hidden" name="employeeId" value={e.id} />
                    {!e.email?.endsWith("@gcofla.com") && <input name="email" placeholder="name@gcofla.com" />}{" "}
                    <select name="role" defaultValue="">
                      <option value="" disabled>Role</option>
                      <option value="sales">Sales</option><option value="manager">Manager</option>
                      <option value="office">Office</option><option value="shop">Shop (no money)</option><option value="owner">Owner</option>
                    </select>{" "}
                    <select name="storeId" defaultValue=""><option value="">Any store</option>{STORES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>{" "}
                    <button className="quiet">Add as staff</button>
                  </form>
                )}</td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
    </>
  );
}
