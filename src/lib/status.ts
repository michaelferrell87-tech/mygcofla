// Statuses worked out from the records, never stored (SSP's lib/orderstatus.js pattern), and one
// "where is it" wording used on every screen (SSP's lib/where.js).

export type PaymentState = "unpaid" | "deposit" | "paid" | "financed";

export function paymentState(deal: { saleTotalCents: number; financeApproved: boolean }, payments: { amountCents: number; state: string }[]): { state: PaymentState; paidCents: number; dueCents: number } {
  const paid = payments.filter((p) => p.state === "cleared").reduce((s, p) => s + p.amountCents, 0);
  const due = Math.max(0, deal.saleTotalCents - paid);
  const state: PaymentState = paid >= deal.saleTotalCents ? "paid" : deal.financeApproved ? "financed" : paid > 0 ? "deposit" : "unpaid";
  return { state, paidCents: paid, dueCents: due };
}

// Confirmed = verified funds received in full (Michael, Dec 8): finance approval alone is not enough.
// It drives the website delist and commission.
export const isConfirmed = (s: PaymentState) => s === "paid";

// "manual": MyGCOFLA can't do or see this step, so a person does it by hand outside the app. It is
// never an alarm and never holds a cart open: count it as done in any overall status.
export type StepView = { key: string; label: string; state: "done" | "waiting" | "todo" | "problem" | "manual"; detail: string };

export type CloseFacts = {
  deq: { workbookState: string } | null;
  commission: { state: string; amountCents: number | null } | null;
  owner: { toCustomerId: string } | null;
  dealCustomerId: string;
  payment: PaymentState;
  listing: { state: string; lastError: string | null } | null;
  warranty: { how: string; registeredAt: Date | null; deadline: string | null; make: string }[];
  floorplan: { payoffState: string } | null;
  qr: string | null;
  // The website adapter can take a listing down (its supports.delist). Left out, it counts as not
  // connected, so the close never says a cart isn't listed on a site it can't see.
  websiteConnected?: boolean;
};

// Every step of the sold-car close, as done or what's missing, for the unit's page and the lists.
export function closeSteps(f: CloseFacts): StepView[] {
  const confirmed = isConfirmed(f.payment);
  const out: StepView[] = [];
  out.push({ key: "payment", label: "Payment", state: confirmed ? "done" : "waiting", detail: { unpaid: "Unpaid", deposit: "Deposit taken, balance due", paid: "Paid in full", financed: "Finance approved, waiting on funds" }[f.payment] });
  out.push(!f.deq ? { key: "deq", label: "Sold with DEQ row", state: "todo", detail: "No DEQ row yet" }
    : { key: "deq", label: "Sold with DEQ row", state: "done", detail: f.deq.workbookState === "appended" ? "In MyGCOFLA and the workbook" : "In MyGCOFLA. The workbook copy isn't automatic yet." });
  out.push(!f.commission ? { key: "commission", label: "Commission line", state: "todo", detail: "Not drafted" }
    : f.commission.state === "needs_rule" ? { key: "commission", label: "Commission line", state: "problem", detail: "No rule on file covers this sale" }
    : f.commission.state === "waiting_on_funds" ? { key: "commission", label: "Commission line", state: "waiting", detail: "Waiting on funds" }
    : { key: "commission", label: "Commission line", state: "done", detail: f.commission.state === "paid" ? "Paid" : "Ready for the Wednesday list" });
  out.push(f.owner && f.owner.toCustomerId === f.dealCustomerId ? { key: "owner", label: "Owner record", state: "done", detail: f.qr ? `Moved to the customer; QR ${f.qr} opens their cart` : "Moved to the customer" }
    : { key: "owner", label: "Owner record", state: "todo", detail: "Owner not moved to the customer" });
  // No listing, or only a draft: MyGCOFLA can say "Not listed" only when it is connected to the site.
  out.push(!f.listing || f.listing.state === "draft" ? (f.websiteConnected ? { key: "website", label: "Website", state: "done", detail: "Not listed" }
      : { key: "website", label: "Website", state: "manual", detail: "MyGCOFLA isn't connected to the website yet. If this cart is listed, take it down on the GCR site by hand." })
    : f.listing.state === "delisted" ? { key: "website", label: "Website", state: "done", detail: "Taken off the website" }
    : !confirmed ? { key: "website", label: "Website", state: "waiting", detail: "Still listed; comes down once payment is confirmed" }
    : { key: "website", label: "Website", state: "problem", detail: f.listing.lastError ? `Still listed: ${f.listing.lastError}` : "Still listed after a confirmed sale" });
  for (const w of f.warranty) {
    out.push(w.registeredAt ? { key: `warranty:${w.make}`, label: `${w.make} warranty`, state: "done", detail: "Registered" }
      : { key: `warranty:${w.make}`, label: `${w.make} warranty`, state: "todo", detail: w.how === "portal" ? `Register on the portal${w.deadline ? ` by ${w.deadline}` : ""}` : `How to register isn't on file${w.deadline ? `; due by ${w.deadline}` : ""}` });
  }
  if (f.floorplan) {
    const s = f.floorplan.payoffState;
    out.push({ key: "floorplan", label: "Floor plan payoff", state: s === "cleared" ? "done" : s === "sent_to_bank" ? "waiting" : "todo",
      detail: s === "cleared" ? "Payoff cleared" : s === "sent_to_bank" ? "Sent to bank (scheduled, not yet cleared)" : "Payoff due" });
  }
  return out;
}

export const UNIT_STATE_LABEL: Record<string, string> = {
  in_stock: "In stock", held: "Held", sold: "Sold", rental_fleet: "Rental fleet", loaner: "Loaner", service: "In service",
};
