# Open questions, and what the code does until they're answered

Each one is a seam in the code, so an answer changes one file, not the close.

| Question | Waiting on | What the code does meanwhile | Where it plugs in |
|---|---|---|---|
| GCR vehicle listings API: docs, and the $50/month access | Caleb, via Michael or Joel | Listing and delist run against a fake website; `WEBSITE_ADAPTER=gcr` throws "not connected" and the step shows as waiting, never as done | `src/adapters/website/gcr.ts` |
| Motorcode: do stickers open motorcode.com, when does the contract end, will they repoint or export | Michael | New carts get MyGCOFLA QR stickers (`/q/<code>`); `unit.motorcode_profile_id` holds the old link until carts are moved over | `src/lib/owner.ts`, a one-time import script later |
| Warranty form per make; how HuntVe, Kawasaki and the battery makers register | Michael | A generic filled-in form prints; Club Car and MadJax prompt their portals; others show "how isn't on file"; Eco Battery gets a 60-day deadline | `src/lib/warranty.ts` |
| Floor plan: DLL only, or a Kawasaki floor plan too; can DLL export the statement | Michael | Lines are entered per cart; a statement PDF reader is a seam, and each line it reads waits for a person to confirm | `floorplan_line`, a reader in `src/lib/` later |
| Which payments count as confirmed; who marks checks and ACH | Michael | Confirmed = paid in full or finance approved. Owner, manager and office can mark checks, ACH, QuoteMachine and finance approval | `src/lib/status.ts`, `app/actions.ts` |
| Company Zapier account and plan | Michael | Two hooks are built (`payment`, `finance-approved`), shut until `ZAPIER_HOOK_SECRET_SHA256` is set | `app/api/zapier/[hook]/route.ts`, `docs/ZAPS.md` |
| Commission over $3,000 GP, and the battery add-on amount | Michael / John | Under $3,000 GP pays the flat $200; over it, or a battery add-on, the line shows "needs a rule" on the home page instead of guessing | `src/lib/rules.ts` (`overGpPercent`, `batteryAddOnCents`) |
| Who approves the weekly commission list | Michael | Lines go ready → approved → paid; approval isn't wired to a person yet | `commission_line.state` |
| Lightspeed: four shops in one account; carts serialized | Michael (phase 0 check) | The R-Series client reads sales by serial and maps shops to stores by `store.lightspeed_shop_id`; nothing is written back | `src/adapters/lightspeed/client.ts` |
| DEQ workbook columns John and accounting use | John / accounting | A DEQ row is kept in MyGCOFLA; appending to the workbook through Microsoft Graph is a seam | `src/adapters/graph/deq.ts` |
| Sign-in: gcofla.com Microsoft accounts for everyone, or PINs for lot and shop | Michael | Microsoft (Entra) sign-in is a seam; `AUTH_MODE=dev` works on a laptop or protected preview only; production signs in nobody until Entra is set up | `src/lib/auth.ts` |
| QuoteMachine: keep for invoicing | Michael | QuoteMachine payments come in by hand or by the `payment` Zap | — |
| Web address for the app and the QR stickers | Michael | Stickers use `APP_URL`; set it to the lasting address before printing real stickers | `.env`, sticker page |
| Monthly budget ceiling | Michael | Cron runs every 15 minutes over the last 45 days of deals | `vercel.json` |
