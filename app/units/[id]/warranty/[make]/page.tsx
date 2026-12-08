import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { currentActor } from "@/lib/auth";
import { unitView } from "@/lib/unitView";
import { makerWarranty } from "@/lib/warranty";

// The make's warranty form, filled in from the sale, ready to print and sign. The signature is the
// customer's; this page only fills the rest. Each maker's own form layout replaces this generic one
// once Michael sends the forms (open question).
export default async function WarrantyForm({ params }: { params: Promise<{ id: string; make: string }> }) {
  const { id, make } = await params;
  const db = await getDb();
  if (!(await currentActor(db))) return <p><a href="/signin">Sign in</a> first.</p>;
  const v = await unitView(db, id);
  const w = v?.warranty.find((x) => x.make === decodeURIComponent(make));
  if (!v || !w) notFound();
  const m = makerWarranty(w.make);
  return (
    <div className="form">
      <h1>{w.make} warranty registration</h1>
      <table>
        <tbody>
          {Object.entries(w.fields).map(([k, val]) => <tr key={k}><th>{k}</th><td>{val || " "}</td></tr>)}
          {w.deadline && <tr><th>Register by</th><td>{w.deadline}</td></tr>}
        </tbody>
      </table>
      <p style={{ marginTop: "3em" }}>Customer signature ______________________________ Date ____________</p>
      <p style={{ marginTop: "2em" }}>Dealer ______________________________ Date ____________</p>
      <p className="noprint muted">{m.note} Use your browser's Print (Ctrl+P).</p>
    </div>
  );
}
