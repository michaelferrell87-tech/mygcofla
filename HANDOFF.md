# MyGCOFLA handoff

Dec 8, 2026. For the next developer or Claude Code session picking this up cold.

## Prompt to paste into Claude Code

```
Start in plan mode. Don't change any code yet.

This is MyGCOFLA, the golf cart ERP for Golf Cars of Louisiana's four stores (Westlake, Bossier,
Baton Rouge, New Orleans). Read HANDOFF.md first, then CLAUDE.md, README.md, docs/PLAN.md,
docs/OPEN-QUESTIONS.md, docs/ENTRA.md and docs/ZAPS.md, then the code under src/ and app/.

Run `npm install`, `npx tsc --noEmit`, `npx vitest run` and `npx next build` to confirm the
starting point is green (40 tests should pass).

Then propose the next plan: confirm or change the order under "Where we're going", say what you'd
build next and why, list what you need from me, and wait for my yes before editing code.
Rules that stay in force: Lightspeed keeps money and stock and phase 1 never writes back to it;
no secrets or real env values in the repo; nothing sends mail or messages to a customer without a
person approving it; no deploys, env changes or merges unless I ask.
```

## Where we are

**Built and green.** Next.js 16 app with 40 passing tests, a clean type check and a clean
production build. It runs with no setup: with `DATABASE_URL` empty it uses an in-memory Postgres
(PGlite) with demo data and fake adapters.

**Phase 1, the sold-car close, works end to end on the demo data.** Mark sold runs 16 checks, then
the close steps, and every outside step goes through a journal so nothing is retried blindly.

**Blocked, and on whom:**
- **GitHub repo:** GitHub refused to let Claude create it. Michael creates an empty private repo
  `mygcofla` under `michaelferrell87-tech`, and adds it to the Claude GitHub app if that app is set to
  selected repos. Then the code is pushed (one local commit history is ready).
- **Vercel:** project `mygcofla` gets created right after the push. Env values need Michael's word.
- **GCR listings API:** Caleb owes the docs (and the ~$50/month access). Until then the website
  adapter is a fake, and John may drop GCR anyway.

Where the code is until the push: the project's shared files, folder `mygcofla` (with its `.git`)
and `mygcofla-main.bundle` (`git clone mygcofla-main.bundle mygcofla`).

## Where we're going

MyGCOFLA becomes the full golf cart ERP for the four stores, sitting on top of Lightspeed, which
keeps the money and stock. It follows SSP/MySSP's rule and flow structure (computed status, fixed
checks before a state change, journaled outside steps, exception lists, adapters with fakes), with
Tech Assist built in as the service module.

Proposed order, for Claude Code to confirm in plan mode:

1. Finish the phase 1 sold-car close (real Lightspeed connection, Entra sign-in live, Neon, Vercel).
2. Easy website listing, vendor-swappable, because John may drop GCR.
3. Inventory intake (the paste-in intake exists; next is invoices and floor plan statements).
4. Commission workflow (plans and weekly approval exist; next is the paid step and pay reports).
5. Tech Assist: service and diagnostics.
6. Rentals.
7. Mailbox hookups, later.
8. Automation throughout via the Lightspeed API, Zapier and CTI.

## Stack

Next.js 16.5 App Router, React 19, TypeScript strict, Drizzle ORM and drizzle-kit, Neon serverless
Postgres (PGlite in memory when `DATABASE_URL` is unset), Vitest, Vercel cron every 15 minutes,
jose for Microsoft ID tokens and session cookies, qrcode for the optional stickers.

## Run it

```
npm install
npx next dev                 # AUTH_MODE=dev in .env.local; /dev switches the demo person
npx vitest run               # 40 tests
npx tsc --noEmit
npx next build
npm run check:size           # no file over 400 lines
```

Real database: `DATABASE_URL=... npm run db:migrate`, then `STAFF_CONFIRM=yes npm run db:staff`
to load `config/staff.ts`. `npm run db:seed` loads demo data and refuses production.
Migrations are in `drizzle/` (0000 to 0003).

## What phase 1 does

From a cart's page, **Mark sold** finds the Lightspeed sale by the cart's serial and runs 16 checks:
signed in; role can sell; sign-in linked to a Lightspeed employee; cart exists; cart is in stock or
held (not already sold); the page isn't stale (row version); cost is on file; Lightspeed answered;
a sale carries the serial; the sale isn't voided; the sale is completed; the serial on the line
matches; the sale has a customer; the sale totals more than $0; the sale was rung at this cart's
store; this sale isn't already closed for this cart.

Then the close steps, each tracked until done:
- **Payment status.** Paid in full or finance approved = confirmed.
- **Sold with DEQ row**, kept in the app; the workbook append waits on Microsoft Graph.
- **Commission line** from the salesperson's approved plan, held until funds are confirmed.
- **Owner record** moved to the customer, keyed by serial.
- **Website**: delisted once payment is confirmed.
- **Warranty**: registration prompt per make, printable form, deadline; Jordon's job.
- **Floor plan payoff**: due → sent to bank → cleared.
- **Extended warranties** on the cart, with a customer notice that needs approval.

The home page lists everything waiting on someone, with who it waits on.

## Adapters

| Adapter | State |
|---|---|
| Lightspeed R-Series | Real client written (reads sales by serial, maps shops to stores); fake used until credentials are set. Read only. |
| Website (GCR) | Fake. `WEBSITE_ADAPTER=gcr` throws "not connected" until Caleb's docs. |
| DEQ workbook (Microsoft Graph) | Stub; rows wait in the app. |
| Zapier hooks `payment`, `finance-approved` | Built; shut until `ZAPIER_HOOK_SECRET_SHA256` is set. |
| Microsoft (Entra) sign-in | Built and tested with a local key set; needs the app registration (docs/ENTRA.md). |

## Decisions Michael made on Dec 8

- **Sign-in:** each person signs in once per device with their GCOFLA Microsoft account, then uses a
  PIN daily, so no browser extension. Lightspeed's API doesn't expose employee PINs, so the PIN is
  MyGCOFLA's own; staff can choose the same digits as their Lightspeed PIN. Five wrong tries clear it.
- **The serial number is the source of truth.** QR stickers are optional (sale carts, rentals) and
  never gate a step.
- **Motorcode:** no contract.
- **Extended warranties:** provider, policy number, coverage, start and end dates and term on the
  cart and the owner record. A customer notice is drafted; an owner or manager approves it; a person
  sends it and marks it sent. Nothing sends by itself. Coverage ending within 30 days is flagged.
- **Zapier:** the company has an account; Alexis doesn't own it.
- **Alexis Sanders** (alexis@gcofla.com) confirms payments and approves commission plans and the
  weekly commission. **Keelie** also confirms payments (her address is still to be confirmed).
- **Jordon Chargois** (jordon@gcofla.com) gets the warranty registrations.
- **Commission is per person.** Salespeople and managers enter their own structure (GP tiers, flat
  or percent, battery add-on) the first time they sign in. It counts only once Alexis approves it,
  and nobody approves their own. The over-$3,000 GP rule is Michael's alone.
- **APP_URL** is the Vercel address for now; a company domain can replace it.
- **Floor plan:** per cart, labeled "Floor plan", options DLL, VGM and Kawasaki. The word "lender"
  doesn't appear on screen.
- **Payment confirmed:** a payment rung in Lightspeed counts. ACH, QuoteMachine and check payments
  wait for Alexis or Keelie (or an owner) to confirm.

## Still open

- Michael: create the repo (above).
- Caleb: GCR API docs and access.
- Keelie's full name and gcofla.com address (she's skipped by `db:staff` until then).
- Each salesperson's and manager's commission plan, entered at first sign-in, including Michael's
  over-$3,000 GP rate.
- Whether Lightspeed sale lines can carry extended warranties, so they come in on their own.
- Warranty registration steps for HuntVe, Kawasaki and the battery makers.
- DEQ workbook columns; whether DLL, VGM or Kawasaki can export statements; monthly budget.

## Next steps after the push

1. Create Vercel project `mygcofla` from the repo (Next.js preset). Verify the team first.
2. Create a Neon database (Vercel's Neon integration is simplest), set `DATABASE_URL`, run
   `npm run db:migrate`, then `STAFF_CONFIRM=yes npm run db:staff`.
3. Set env vars (names in `.env.example`): `APP_URL`, `SESSION_SECRET`, `OWNER_EMAILS`,
   `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`, `CRON_SECRET`, the Lightspeed four,
   and later `ZAPIER_HOOK_SECRET_SHA256` and the GCR pair. Leave `AUTH_MODE` unset in production.
4. Register the Entra app (docs/ENTRA.md) with redirect `<APP_URL>/api/auth/callback`.
5. Connect Lightspeed (read only), check four shops in one account and serialized carts.
6. First real close on one cart with Alexis watching, then roll out store by store.
