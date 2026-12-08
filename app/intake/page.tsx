import { getDb } from "@/db/client";
import { stores } from "@/db/schema";
import { currentActor } from "@/lib/auth";
import { IntakeForm } from "./IntakeForm";

// Receiving a vendor invoice: each cart gets its record, prep cost from the store's rule, a QR code,
// and a match to its Lightspeed item. Reading the invoice PDF straight in is an open seam
// (parseInvoicePdf); until then the lines are pasted.
export default async function Intake() {
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor) return <p><a href="/signin">Sign in</a> first.</p>;
  if (actor.role === "shop") return <p>Your role can't receive invoices.</p>;
  const list = await db.select({ id: stores.id, name: stores.name }).from(stores);
  return (<><h1>Receive an invoice</h1><IntakeForm stores={list} /></>);
}
