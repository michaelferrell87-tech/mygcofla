import { cookies } from "next/headers";
import { inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { people } from "@/db/schema";
import { DEVICE_COOKIE, readDevice } from "@/lib/session";
import { pinSignIn } from "./actions";

// Everyday sign-in: pick your name and enter your PIN. The first time on a device, or after too many
// wrong PINs, sign in with your gcofla.com Microsoft account instead.
export default async function SignIn({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  const ids = process.env.SESSION_SECRET ? await readDevice((await cookies()).get(DEVICE_COOKIE)?.value) : [];
  const here = ids.length ? (await (await getDb()).select().from(people).where(inArray(people.id, ids))).filter((p) => p.active && p.pinHash) : [];
  return (
    <div className="card" style={{ maxWidth: 420 }}>
      <h1>Sign in</h1>
      {e && <p className="note tone-red">{e}</p>}
      {here.length > 0 && (
        <form action={pinSignIn}>
          <label>Name <select name="person">{ids.map((id) => here.find((p) => p.id === id)).filter(Boolean).map((p) => <option key={p!.id} value={p!.id}>{p!.name}</option>)}</select></label><br />
          <label>PIN <input name="pin" type="password" inputMode="numeric" autoComplete="off" pattern="\d{4,6}" required autoFocus /></label>{" "}
          <button>Sign in</button>
        </form>
      )}
      <p><a href="/api/auth/login">{here.length ? "Someone else? Sign in with Microsoft" : "Sign in with your gcofla.com Microsoft account"}</a></p>
      <p className="muted">After the first Microsoft sign-in on this device, you'll use a PIN.</p>
    </div>
  );
}
