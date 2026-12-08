import { asc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { lsEmployees, people } from "@/db/schema";
import { adapters } from "@/adapters";
import { LightspeedClient } from "@/adapters/lightspeed/client";
import { currentActor } from "@/lib/auth";
import { lightspeedState } from "@/lib/connections";
import { connectionStatus, scopes } from "@/lib/lightspeedConnect";
import { keyOn } from "@/lib/sealed";
import { readShopList, screenState, storeLinks, SAY, STORES, type LightspeedAdmin, type Screen } from "@/lib/lightspeedSync";
import { addStaffAction, readLightspeedAction } from "./actions";
import { Checklist, checklist, when } from "./Checklist";
import { StoreLinks } from "./StoreLinks";

type Conn = NonNullable<Awaited<ReturnType<typeof connectionStatus>>>;

// Owner screen: connect the company's Lightspeed account (read only), link the four stores to their
// Lightspeed shops, and add Lightspeed employees as staff with a role. Nothing here writes to
// Lightspeed. Once connected, the shop list is read live on each visit (it is never stored); that one
// read also tells whether the saved sign-in still works.
export default async function LightspeedPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor) return <p><a href="/signin">Sign in</a> first.</p>;
  if (actor.role !== "owner") return <p>The Lightspeed screen is for owners.</p>;
  const ls = adapters().lightspeed;
  const conn = await connectionStatus(db);
  const state = lightspeedState({ adapterName: ls.name, clientSet: LightspeedClient.configured(), keySet: keyOn(), connected: conn !== null });
  const read = state === "connected" ? await readShopList(ls as unknown as Partial<LightspeedAdmin>) : null;
  const screen = screenState(state, read);
  const links = await storeLinks(db);
  const employees = await db.select().from(lsEmployees).orderBy(asc(lsEmployees.lastName), asc(lsEmployees.firstName));
  const staff = await db.select({ id: people.id, name: people.name, role: people.role, lightspeedEmployeeId: people.lightspeedEmployeeId }).from(people);
  const linkedTo = (empId: string) => staff.find((p) => p.lightspeedEmployeeId === empId);
  const readAt = employees.reduce<Date | null>((at, e) => (!at || e.syncedAt > at ? e.syncedAt : at), null);
  const live = screen === "connected" || screen === "shops refused" || screen === "no answer";
  const steps = checklist({
    screen, readAt, stores: links,
    account: conn && { name: conn.accountName || `account ${conn.accountId}`, connectedAt: conn.connectedAt },
    notAdded: readAt ? employees.filter((e) => !e.archived && !linkedTo(e.id)).length : null,
  });
  return (
    <>
      <h1>Lightspeed</h1>
      <Checklist steps={steps} />
      {msg && <p className="note">{msg}</p>}
      <h2>Connection</h2>
      <Connection screen={screen} conn={conn} />
      <h2>Read shops and employees</h2>
      {live
        ? (
          <form action={readLightspeedAction}>
            <p><button>Read shops and employees from Lightspeed</button> <span className="muted">Reads only. Links each store that has no shop yet by name, and links staff by email.</span></p>
          </form>
        )
        : <p className="muted">{screen === "demo" ? "Nothing to read in the demo." : screen === "expired" || screen === "unopenable" ? "Connect again first." : "Connect Lightspeed first."}</p>}
      <StoreLinks stores={links} shops={read && "shops" in read ? read.shops : null} screen={screen} />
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

// Step 1 in detail: what is missing, the Connect button, or the connection and whether it still works.
function Connection({ screen, conn }: { screen: Screen; conn: Conn | null }) {
  if (screen === "demo") return <p className="muted">Demo: this copy uses a stand-in Lightspeed with made-up sales, so there is nothing to connect here.</p>;
  if (screen === "client not set" || screen === "token key not set") return (
    <>
      <p className="note">Lightspeed can't be connected yet: the setup in Vercel isn't finished. Ask Claude to finish it; nothing for you to do here until then.</p>
      <p className="muted">Missing: {screen === "client not set" ? "the Lightspeed API client" : "the token key"}</p>
    </>
  );
  if (screen === "ready" || !conn) return (
    <>
      <p className="muted">Not connected yet.</p>
      <form action="/api/lightspeed/connect" method="post">
        <p><button>Connect Lightspeed</button> <span className="muted">Read only: {scopes()}. Sign in to the Golf Cars of Louisiana account when Lightspeed asks.</span></p>
      </form>
    </>
  );
  const bad = screen === "expired" ? SAY.expired : screen === "unopenable" ? SAY.unopenable : null;
  return (
    <>
      <p>Connected to <b>{conn.accountName || `account ${conn.accountId}`}</b> (account {conn.accountId}) on {when(conn.connectedAt)}. Access: {conn.scope}.</p>
      {bad && <p className="note bad">{bad}</p>}
      {screen === "no answer" && <p className="note">{SAY.noAnswer}</p>}
      <form action="/api/lightspeed/connect" method="post">
        <p><button className={bad ? undefined : "quiet"}>Connect again</button></p>
      </form>
    </>
  );
}
