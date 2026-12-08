# Zaps that post into MyGCOFLA

The company has a Zapier account (Michael, Dec 8). Nothing is connected yet: each hook stays shut
until its secret's hash is set on Vercel, and the Zaps are built in that account by whoever owns it.

Every Zap posts JSON to `https://<app>/api/zapier/<hook>` with the header `X-Hook-Secret: <secret>`.
Only the secret's SHA-256 is stored on Vercel (`ZAPIER_HOOK_SECRET_SHA256`); the secret itself lives
in Zapier. Every post is kept as it arrived, counted once by its `ref`, and can be replayed.

## payment
A payment Lightspeed doesn't carry (QuoteMachine, ACH, a lender funding).

```json
{ "lightspeedSaleId": "70001", "source": "quotemachine", "ref": "QM-12345", "amount": "1649.45" }
```
`dealId` or `quotemachineInvoice` (e.g. "INV-1234", matched to the deal's QuoteMachine invoice) works
in place of `lightspeedSaleId`. A QuoteMachine Zap also sends `status` (only "paid" is recorded; a
declined charge is kept and skipped), plus `customer` and `method` for the home list. `source` is one of quotemachine, ach, check, finance;
anything else is recorded as zapier. QuoteMachine, ACH, check and zapier payments arrive as
**pending** and count only once Alexis or Keelie (or an owner) confirms them in MyGCOFLA; a payment
rung in Lightspeed counts on its own.

## finance-approved
A lender approved the customer's financing. Shown on the deal as "Finance approved, waiting on
funds". It does not confirm the sale: the delist and commission wait until the lender's funds are
recorded as a payment and Alexis or Keelie (or an owner) confirms them.

```json
{ "lightspeedSaleId": "70001", "lender": "Sheffield", "ref": "SHF-889" }
```

A post that matches no deal answers 202 and is kept. It shows on the home list as "QuoteMachine
payment waiting on a sale" (for Alexis and Keelie), and the 15-minute sync applies it once the sale is
in MyGCOFLA.

## Planned Zap: QuoteMachine payment received (Dec 8, paused)
Trigger: QuoteMachine "Invoice Payment Transaction Updated" on the **Golf Cars of Louisiana** QuoteMachine
account (not the Southern Bicycle Co. account). Action: POST to `/api/zapier/payment` with
`quotemachineInvoice` = invoice identifier, `ref` = last payment transaction id, `amount` = its
amount, `status` = its status, `source` = "quotemachine", `customer`, `method`. Before it goes live:
the GCofLA QuoteMachine sign-in in Zapier, `ZAPIER_HOOK_SECRET_SHA256` on Vercel, and a way past the
Vercel deployment protection for Zapier's posts.
