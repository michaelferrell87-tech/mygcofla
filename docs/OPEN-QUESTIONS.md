# Open questions, and what the code does until they're answered

Each one is a seam in the code, so an answer changes one file, not the close.

| Question | Waiting on | What the code does meanwhile | Where it plugs in |
|---|---|---|---|
| GCR vehicle listings API: docs, and the $50/month access | Caleb, via Michael or Joel | Listing and delist run against a fake website; `WEBSITE_ADAPTER=gcr` throws "not connected" and the step shows as waiting, never as done. John may drop GCR, so the website is a swappable adapter | `src/adapters/website/gcr.ts` |
| Warranty form per make; how HuntVe, Kawasaki and the battery makers register | Michael | A generic filled-in form prints; Club Car and MadJax prompt their portals; others show "how isn't on file"; Eco Battery gets a 60-day deadline. Jordon gets the registrations | `src/lib/warranty.ts` |
| Can Lightspeed sale lines carry extended warranties (so they come in by themselves) | Michael (phase 0 check) | The office adds each policy on the cart page | `src/lib/extendedWarranty.ts` |
| Keelie's full name and gcofla.com address | Michael | She is in `config/staff.ts` as a payment confirmer and is skipped until her address is filled in | `config/staff.ts` |
| Each salesperson's and manager's commission plan, and Michael's over-$3,000 GP rate | Each of them, at first sign-in; Alexis approves | Lines with no approved plan show "can't be worked out yet" instead of guessing | `/commission/mine`, `src/lib/commissionPlan.ts` |
| Lightspeed: four shops in one account; carts serialized | Michael (phase 0 check) | The R-Series client reads sales by serial and maps shops to stores by `store.lightspeed_shop_id`; nothing is written back | `src/adapters/lightspeed/client.ts` |
| DEQ workbook columns John and accounting use | John / accounting | A DEQ row is kept in MyGCOFLA; appending to the workbook through Microsoft Graph is a seam | `src/adapters/graph/deq.ts` |
| Can DLL, VGM or Kawasaki export their statements | Michael | Floor plan lines are entered per cart; a statement reader is a seam, and each line it reads waits for a person | `floorplan_line` |
| Monthly budget ceiling | Michael | Cron runs every 15 minutes over the last 45 days of deals | `vercel.json` |

## Answered by Michael, Dec 8, 2026

- **Sign-in:** Microsoft (gcofla.com) once per device, then a PIN daily. Lightspeed's API has no PINs, so the PIN is MyGCOFLA's own; people can reuse their Lightspeed digits. No browser extension. See docs/ENTRA.md.
- **App address:** the Vercel production address for now, kept in `APP_URL` so a company domain can replace it.
- **Motorcode:** no contract. The serial number is the source of truth; the owner record is kept by serial. QR stickers are optional (sale carts, rentals) and never gate a step.
- **Extended warranties:** provider, policy number, coverage, start and end dates and term per cart, on the owner record; a customer notice is drafted and needs an owner or manager to approve it; a person sends it and marks it sent. Nothing sends by itself.
- **Zapier:** the company has an account (not Alexis's). Hooks stay shut until their secret hashes are set.
- **People:** Alexis Sanders confirms payments and approves commission plans and weekly commission. Jordon Chargois gets warranty registrations. Keelie also confirms payments.
- **Commission:** per person. Salespeople and managers enter their own plan at first sign-in; it counts once Alexis approves it; nobody approves their own. The over-$3,000 GP rule is Michael's alone.
- **Floor plan:** three, per cart: DLL, VGM and Kawasaki. The screen says "Floor plan", not "lender".
- **Payment confirmed:** a payment rung in Lightspeed counts. ACH, QuoteMachine and check payments wait for Alexis or Keelie (or an owner) to confirm. Finance approval still confirms a financed sale.
