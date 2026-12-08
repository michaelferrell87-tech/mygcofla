"use client";
import Link from "next/link";
import { useActionState } from "react";
import { intakeAction, type IntakeState } from "../actions";

export function IntakeForm({ stores }: { stores: { id: string; name: string }[] }) {
  const [state, act, pending] = useActionState<IntakeState, FormData>(intakeAction, null);
  return (
    <>
      <form action={act} className="card">
        <label>Store <select name="store">{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>{" "}
        <label>Vendor <input name="vendor" required placeholder="Club Car" /></label>{" "}
        <label>Invoice no. <input name="invoice" required /></label>{" "}
        <label>Invoice date <input name="date" type="date" /></label>
        <p className="muted">One cart per line: serial, make, model, year, color, seats, power, cost. A header line is fine.</p>
        <textarea name="rows" rows={8} style={{ width: "100%" }} placeholder="CC2412-123456,Club Car,Onward 4PL,2025,Black,4,lithium,11500.00" />
        <button disabled={pending}>{pending ? "Receiving…" : "Receive carts"}</button>
      </form>
      {state && (
        <div className={`card ${state.problems.length ? "tone-amber" : "tone-green"}`}>
          <p>{state.message}</p>
          {state.problems.length > 0 && <ul>{state.problems.map((p, i) => <li key={i}>Line {p.row}{p.serial ? ` (${p.serial})` : ""}: {p.message}</li>)}</ul>}
          {state.created.length > 0 && <ul>{state.created.map((c) => <li key={c.unitId}><Link href={`/units/${c.unitId}`}>{c.serial}</Link>, QR {c.qr}, <Link href={`/units/${c.unitId}/sticker`}>print sticker</Link></li>)}</ul>}
        </div>
      )}
    </>
  );
}
