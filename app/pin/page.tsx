import { choosePin } from "../signin/actions";

// Set once, right after the first Microsoft sign-in (or after a locked PIN).
export default async function Pin({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  return (
    <div className="card" style={{ maxWidth: 420 }}>
      <h1>Choose your PIN</h1>
      <p className="muted">4 to 6 digits. You can use the same digits as your Lightspeed PIN. You'll use it to sign in every day on this device.</p>
      {e && <p className="note tone-red">{e}</p>}
      <form action={choosePin}>
        <label>PIN <input name="pin" type="password" inputMode="numeric" autoComplete="new-password" pattern="\d{4,6}" required autoFocus /></label><br />
        <label>Again <input name="confirm" type="password" inputMode="numeric" autoComplete="new-password" pattern="\d{4,6}" required /></label><br />
        <button>Save PIN</button>
      </form>
    </div>
  );
}
