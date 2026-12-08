import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { currentActor, seesMoney, seesCommission } from "@/lib/auth";
import { unitView } from "@/lib/unitView";
import { publishBlockers } from "@/lib/listing";
import { UNIT_STATE_LABEL, type StepView } from "@/lib/status";
import { dollars } from "@/lib/util";
import { markSoldAction, refreshAction, publishAction, setPriceAction, paymentAction, warrantyDoneAction, payoffAction, settleAction, extendedWarrantyAction, noticeAction, floorplanAction, confirmPaymentAction } from "../../actions";
import { canConfirmPayments } from "@/lib/payments";
import { LENDERS, DEFAULT_LENDER } from "@/lib/floorplan";
import { noticeText } from "@/lib/extendedWarranty";

const TONE: Record<StepView["state"], string> = { done: "tone-green", waiting: "tone-amber", todo: "tone-amber", problem: "tone-red", manual: "muted" };
const OFFICE = ["owner", "manager", "office"];

export default async function UnitPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  const { id } = await params;
  const { msg } = await searchParams;
  const db = await getDb();
  const actor = await currentActor(db);
  if (!actor) return <p><a href="/signin">Sign in</a> first.</p>;
  const v = await unitView(db, id);
  if (!v) notFound();
  const { unit: u, deal, pay, floor, floorNow, listing } = v;
  const money = seesMoney(actor);
  const office = OFFICE.includes(actor.role);
  const blockers = publishBlockers(u);
  const uncertain = v.handChecks;

  return (
    <>
      <p className="noprint"><Link href="/units">All carts</Link></p>
      <h1>{u.modelYear ?? ""} {u.make} {u.model}</h1>
      {msg && <p className="note">{msg}</p>}
      <div className="grid">
        <div className="card">
          <p><b>Serial:</b> {u.serial}</p>
          <p><b>Store:</b> {v.store?.name}</p>
          <p><b>State:</b> {UNIT_STATE_LABEL[u.state] ?? u.state}</p>
          <p><b>Details:</b> {[u.color, u.seats ? `${u.seats} seats` : null, u.power, u.battery, u.isLsv ? "street legal" : null, u.newOrUsed].filter(Boolean).join(", ")}</p>
          {money && <p><b>Cost:</b> {dollars(u.costCents)} plus prep {dollars(u.prepCents)}</p>}
          {money && <p><b>Price:</b> {u.priceCents == null ? "Not priced" : dollars(u.priceCents)}</p>}
          <p className="noprint">
            <Link href={`/units/${u.id}/sticker`}>QR sticker (optional)</Link>
            {v.warranty.map((w) => <span key={w.id}> · <Link href={`/units/${u.id}/warranty/${encodeURIComponent(w.make)}`}>{w.make} warranty form</Link></span>)}
          </p>
        </div>

        {floor && floorNow && money && (
          <div className={`card ${floorNow.pastTerm ? "tone-red" : floorNow.warn ? "tone-amber" : ""}`}>
            <h2>Floor plan</h2>
            <p>{floor.lender}{floor.transactionNumber ? `, transaction ${floor.transactionNumber}` : ""}</p>
            <p>Floored {floor.floorDate} for {dollars(floor.financedCents)}, {floorNow.daysOnFloor} days on floor.</p>
            {floorNow.daysUntilInterest != null && <p>{floorNow.daysUntilInterest > 0 ? `Interest starts in ${floorNow.daysUntilInterest} days` : "Interest is running"}{floor.rateNote ? ` (${floor.rateNote})` : ""}.</p>}
            {floorNow.nextCurtailment && <p>Next curtailment {dollars(floorNow.nextCurtailment.amountCents)} due {floorNow.nextCurtailment.due}{floorNow.pastTerm ? ", past due" : ""}.</p>}
            <p>Payoff: {{ none: "not due (unsold)", due: "due", sent_to_bank: "sent to bank, not cleared", cleared: "cleared" }[floor.payoffState]}</p>
            {office && floor.payoffState === "due" && (
              <form action={payoffAction}><input type="hidden" name="unitId" value={u.id} /><input type="hidden" name="id" value={floor.id} /><input type="hidden" name="to" value="sent_to_bank" /><button>Payoff sent to bank</button></form>
            )}
            {office && floor.payoffState === "sent_to_bank" && (
              <form action={payoffAction}><input type="hidden" name="unitId" value={u.id} /><input type="hidden" name="id" value={floor.id} /><input type="hidden" name="to" value="cleared" /><button>Payoff cleared</button></form>
            )}
          </div>
        )}
      </div>

      {!floor && money && office && u.state !== "sold" && (
        <details className="card noprint">
          <summary>Put on floor plan</summary>
          <form action={floorplanAction}>
            <input type="hidden" name="unitId" value={u.id} />
            <div className="grid">
              <label>Floor plan<select name="lender" defaultValue={DEFAULT_LENDER}>{LENDERS.map((l) => <option key={l}>{l}</option>)}</select></label>
              <label>Transaction no.<input name="txn" /></label>
              <label>Floor date<input type="date" name="floorDate" required /></label>
              <label>Financed $<input name="financed" required /></label>
              <label>Interest starts<input type="date" name="interestStart" /></label>
              <label>Rate<input name="rateNote" placeholder="e.g. 1-month Term SOFR + 4.50%" /></label>
            </div>
            <p><button>Add floor plan line</button></p>
          </form>
        </details>
      )}

      {!deal && u.state !== "sold" && (
        <div className="card noprint">
          <h2>Sell it</h2>
          <p className="muted">Ring the sale up in Lightspeed first with this serial. Mark sold reads that sale and checks it before anything changes.</p>
          <form action={markSoldAction}>
            <input type="hidden" name="unitId" value={u.id} />
            <input type="hidden" name="version" value={u.version} />
            <label>Lightspeed sale number (if more than one open) <input name="saleId" /></label><br />
            <label><input type="checkbox" name="batteryAddOn" /> Battery add-on sold</label>{" "}
            <label><input type="checkbox" name="lsvTires" /> LSV tires</label><br />
            <button>Mark sold</button>
          </form>
        </div>
      )}

      {deal && pay && (
        <div className="card">
          <h2>Sale to {v.customer?.name ?? "customer"}</h2>
          {money && <p>Sale {dollars(deal.saleSubtotalCents)} plus tax {dollars(deal.taxCents)} = {dollars(deal.saleTotalCents)}. Paid {dollars(pay.paidCents)}, due {dollars(pay.dueCents)}.</p>}
          <ol className="steps">
            {v.steps.filter((s) => s.key !== "commission" || seesCommission(actor)).map((s) => (
              <li key={s.key} className={TONE[s.state]}><b>{s.label}:</b> {s.detail}</li>
            ))}
          </ol>
          {seesCommission(actor) && v.commission && <p>Commission: {v.commission.amountCents == null ? "needs a rule" : dollars(v.commission.amountCents)} ({v.commission.rule}){v.commission.week ? `, paid Wednesday ${v.commission.week}` : ""}.</p>}
          {money && v.pays.filter((p) => p.state === "pending").map((p) => (
            <form key={p.id} action={confirmPaymentAction} className="noprint">
              <input type="hidden" name="unitId" value={u.id} /><input type="hidden" name="id" value={p.id} />
              <span className="tone-amber">Waiting to be confirmed: {p.source} {p.outsideId} {dollars(p.amountCents)}</span>{" "}
              {canConfirmPayments(actor) && <button>Confirm</button>}
            </form>
          ))}
          <form action={refreshAction} className="noprint"><input type="hidden" name="unitId" value={u.id} /><input type="hidden" name="dealId" value={deal.id} /><button>Check Lightspeed again</button></form>
          {office && pay.state !== "paid" && (
            <div className="noprint">
              <form action={paymentAction}>
                <input type="hidden" name="unitId" value={u.id} /><input type="hidden" name="dealId" value={deal.id} />
                <select name="source"><option value="check">Check</option><option value="ach">ACH</option><option value="quotemachine">QuoteMachine</option></select>{" "}
                <input name="amount" placeholder="Amount" size={10} /> <input name="ref" placeholder="Check or reference no." /> <button>Record payment</button>
              </form>
              {!deal.financeApproved && (
                <form action={paymentAction}><input type="hidden" name="unitId" value={u.id} /><input type="hidden" name="dealId" value={deal.id} /><input type="hidden" name="kind" value="finance" /><button>Finance approved</button></form>
              )}
            </div>
          )}
          {v.warranty.filter((w) => !w.registeredAt).map((w) => (
            <form key={w.id} action={warrantyDoneAction} className="noprint"><input type="hidden" name="unitId" value={u.id} /><input type="hidden" name="id" value={w.id} /><button>{w.make} warranty registered{w.portal ? ` on ${w.portal}` : ""}</button></form>
          ))}
        </div>
      )}

      <div className="card">
        <h2>Extended warranties</h2>
        {v.extended.length === 0 && <p className="muted">None on this cart.</p>}
        {v.extended.map((w) => {
          const n = noticeText(w, u, v.customer?.name ?? "there", v.store?.name ?? "");
          return (
            <div key={w.id}>
              <p><b>{w.provider}</b> policy {w.policyNumber}{w.coverage ? `, ${w.coverage}` : ""}: {w.startDate} to {w.endDate}{w.termMonths ? ` (${w.termMonths} months)` : ""}{money && w.priceCents != null ? `, ${dollars(w.priceCents)}` : ""}</p>
              <p className="muted">Customer notice: {w.noticeState === "draft" ? "draft, waiting for an owner or manager to approve" : w.noticeState === "approved" ? "approved, not sent yet" : `sent ${w.noticeSentAt ? new Date(w.noticeSentAt).toLocaleDateString("en-US") : ""}`}</p>
              {w.noticeState !== "sent" && office && (
                <details className="noprint"><summary>Notice to {v.customer?.email ?? "the customer"}</summary><p><b>{n.subject}</b></p><pre style={{ whiteSpace: "pre-wrap" }}>{n.body}</pre></details>
              )}
              <form action={noticeAction} className="noprint">
                <input type="hidden" name="unitId" value={u.id} /><input type="hidden" name="id" value={w.id} />
                {w.noticeState === "draft" && ["owner", "manager"].includes(actor.role) && <button name="to" value="approved">Approve notice</button>}
                {w.noticeState === "approved" && office && <button name="to" value="sent">I sent it</button>}
              </form>
            </div>
          );
        })}
        {office && (
          <form action={extendedWarrantyAction} className="noprint">
            <input type="hidden" name="unitId" value={u.id} />
            <label>Provider <input name="provider" required size={14} /></label>{" "}
            <label>Policy number <input name="policyNumber" required size={14} /></label>{" "}
            <label>Coverage <input name="coverage" size={14} /></label>{" "}
            <label>Starts <input type="date" name="startDate" required /></label>{" "}
            <label>Ends <input type="date" name="endDate" /></label>{" "}
            <label>or months <input name="termMonths" inputMode="numeric" size={3} /></label>{" "}
            {money && <label>Price <input name="price" size={8} /></label>}{" "}
            <button>Add</button>
          </form>
        )}
      </div>

      {money && (
        <div className="card noprint">
          <h2>Website</h2>
          <p>{!listing ? "Not listed." : listing.state === "live" ? `Live${listing.outsideId ? ` (${listing.website} ${listing.outsideId})` : ""}.` : listing.state === "delisted" ? "Taken down." : listing.state === "error" ? `Problem: ${listing.lastError}` : "Draft."}</p>
          {!v.site.publish ? <p className="muted">The website isn't connected yet. List and take down carts on the GCR site by hand.</p>
            : u.state !== "sold" && (blockers.length ? <p className="muted">Before it can go up: {blockers.join(", ")}.</p>
            : <form action={publishAction}><input type="hidden" name="unitId" value={u.id} /><button>{listing?.state === "live" ? "Update listing" : "Put on website"}</button></form>)}
          <form action={setPriceAction}>
            <input type="hidden" name="unitId" value={u.id} /><input type="hidden" name="version" value={u.version} />
            <label>Price <input name="price" defaultValue={u.priceCents == null ? "" : (u.priceCents / 100).toFixed(2)} size={10} /></label>{" "}
            <label>Add photo link <input name="photo" placeholder="https://..." /></label> <button>Save</button>
          </form>
          <p className="muted">{u.photos.length} photo{u.photos.length === 1 ? "" : "s"} on file.</p>
        </div>
      )}

      {uncertain.length > 0 && actor.role !== "shop" && (
        <div className="card tone-red noprint">
          <h2>Outside steps to check by hand</h2>
          <p className="muted">These may or may not have gone through. Check the other system, then settle them here; they are never retried blindly.</p>
          {uncertain.map((j) => (
            <form key={j.key} action={settleAction}>
              <input type="hidden" name="unitId" value={u.id} /><input type="hidden" name="key" value={j.key} />
              {j.system} {j.action}: {j.error ?? j.state}{" "}
              {["owner", "manager"].includes(actor.role) && <><button name="outcome" value="done">It went through</button> <button name="outcome" value="waiting">It didn't; try again</button></>}
            </form>
          ))}
        </div>
      )}
    </>
  );
}
