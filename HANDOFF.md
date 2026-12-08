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
build next and why, say which items under "Suggestions" you'd take, list what you need from
me, and wait for my yes before editing code.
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
- **Vercel env values:** project `mygcofla` exists (team "Michael Ferrell") and built `main` to
  production at mygcofla.vercel.app, but no env vars are set yet, so the live app refuses to start
  (no `DATABASE_URL`). Env values need Michael's word.
- **GCR listings API:** Caleb owes the docs (and the ~$50/month access). Until then the website
  adapter is a fake, and John may drop GCR anyway.

**Repo:** [michaelferrell87-tech/mygcofla](https://github.com/michaelferrell87-tech/mygcofla),
private, created and `main` pushed on Dec 8, 2026.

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
- **Payment status.** Confirmed only when verified funds cover the sale. Finance approval shows
  as "waiting on funds".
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
| Lightspeed R-Series | Real client written (reads sales by serial, maps shops to stores). Read only. Production always uses it and says "not connected" until an owner connects; previews and laptops use the fake until credentials are set. |
| Website (GCR) | Stub that says "not connected" until Caleb's docs. Production always uses it, so a listing or delist waits instead of looking done; previews use a fake unless `WEBSITE_ADAPTER=gcr`. |
| DEQ workbook (Microsoft Graph) | Stub; production always uses it, so rows wait in the app as "not connected". Previews use a fake. |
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
- **Zapier:** Michael's own account ($30 a month); Alexis doesn't own it.
- **Alexis Sanders** (alexis@gcofla.com) confirms payments and approves commission plans and the
  weekly commission. **Keelie** (keelie@gcofla.com) also confirms ACH and QuoteMachine payments.
- **Jordon Chargois** (jordon@gcofla.com) gets the warranty registrations.
- **Commission is per person.** Salespeople and managers enter their own structure (GP tiers, flat
  or percent, battery add-on) the first time they sign in. It counts only once Alexis approves it,
  and nobody approves their own. The over-$3,000 GP rule is Michael's alone.
- **APP_URL:** keep the Vercel address for now (Michael, Dec 8). A move to a gcofla.com address is
  likely later, so APP_URL stays an env setting and is never hardcoded.
- **QR sticker links survive an address change.** Stickers encode a short path, `/q/<code>`, that
  only looks the cart up and redirects, so nothing on the sticker depends on page layout. The
  address part is printed too, so when the app moves: keep the old Vercel address answering and
  sending `/q/` links on to the new one (as MySSP does for ssp-crm.vercel.app), and print stickers
  in bulk only once the final address is set. The code is a random token rather than the serial, so
  a sticker can't be used to guess other carts.
- **Floor plan:** per cart, labeled "Floor plan", options DLL, VGM and Kawasaki. The word "lender"
  doesn't appear on screen.
- **Payment confirmed:** a payment rung in Lightspeed counts. ACH, QuoteMachine and check payments
  wait for Alexis or Keelie (or an owner) to confirm. A financed sale counts as paid only when
  verified funds are received, not when the financing is approved, so the delist and commission
  wait for the funds.

## Still open

- Caleb: GCR API docs and access.
- When to move from the Vercel address to a gcofla.com address (likely later).
- Each salesperson's and manager's commission plan, entered at first sign-in, including Michael's
  over-$3,000 GP rate.
- Whether Lightspeed sale lines can carry extended warranties, so they come in on their own.
- Warranty registration steps for HuntVe, Kawasaki and the battery makers.
- DEQ workbook columns; whether DLL, VGM or Kawasaki can export statements; monthly budget.

## Next steps

1. ~~Create Vercel project `mygcofla` from the repo.~~ Done Dec 8 (team "Michael Ferrell").
2. Create a Neon database (Vercel's Neon integration is simplest), set `DATABASE_URL`, run
   `npm run db:migrate`, then `STAFF_CONFIRM=yes npm run db:staff`.
3. Set env vars (names in `.env.example`): `APP_URL`, `SESSION_SECRET`, `OWNER_EMAILS`,
   `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`, `CRON_SECRET`, the Lightspeed four,
   and later `ZAPIER_HOOK_SECRET_SHA256` and the GCR pair. Leave `AUTH_MODE` unset in production.
4. Register the Entra app (docs/ENTRA.md) with redirect `<APP_URL>/api/auth/callback`.
5. Connect Lightspeed (read only), check four shops in one account and serialized carts.
6. First real close on one cart with Alexis watching, then roll out store by store.

## Related repos

Every repo Claude can see under Michael's GitHub, read on Dec 8, 2026. All are private. The links
work only for people with access. This
session sees only repos attached to it, so any other repo under the account isn't listed here.

| Repo | What it is | How it relates to MyGCOFLA |
|---|---|---|
| [ssp-crm](https://github.com/michaelferrell87-tech/ssp-crm) (MySSP) | Southern Specialty Products' customer intake and order system. Next.js on Vercel, Neon Postgres, Vercel Blob, Lightspeed R-Series over its API, a Chrome extension for steps with no API. Live at myssp.vercel.app (Vercel project `ssp`). Most active repo (pushed Dec 8). | The template. MyGCOFLA copies its rule and flow structure: computed status, a fixed run of checks before a state change, read-back after writes, exception lists, roles where the shop never sees money, PIN sign-in, the hashed-secret Zapier and QuoteMachine hook. Its Lightspeed limits apply here too (quote rewritten whole, no API for Add Received To Inventory, slow down above 80% of the rate limit). |
| [Work-Hub](https://github.com/michaelferrell87-tech/Work-Hub) | "GCOFLA Automations and AI interface named Amigo". A queue snapshot for three workflows: Commission, Motorcode and Quotes. Staff capture a request from any device and an authorized desktop worker resolves it. Has a worker contract (claim, checkpoint, external action, recovery). Branches include `codex/techassist-handoff-review`, which Vercel builds Amigo Desk from. | Source of MyGCOFLA's journal pattern: claim, call, keep the result, never retry an uncertain outside step blindly. Its Commission and Motorcode flows are what phase 1 replaces. |
| [WORK-DESK-CRM](https://github.com/michaelferrell87-tech/WORK-DESK-CRM) (Amigo Desk) | GCOFLA's shop site at techassist-amigo.vercel.app: home, a pilot CRM (one customer), TechAssist (diagnose with manual citations, cases, parts, prices and quotes, manual and bulletin library), the finance calculator with Sheffield programs, Club Car price sheets. Same code also lives on a Work-Hub branch. | The Tech Assist content moves into MyGCOFLA as the Service module (phase 3): serial decoder, manual registry with page citations, bulletins by serial range, warranty send. Its Lightspeed client was the starting point for SSP's. Its pilot CRM feeds the phase 2 customer module. Manuals and PDFs go to Blob, not git. |
| [GCLA-Work-Hub](https://github.com/joelferrell/GCLA-Work-Hub) (Joel's fork) | Joel Ferrell's fork of Work-Hub, last pushed Dec 4. Its README matches Work-Hub's. | Same as Work-Hub. Whether it has changes of its own wasn't checked. |
| [crmgcofla](https://github.com/michaelferrell87-tech/crmgcofla) | Empty: one README with the name only (pushed Nov 4). | An early placeholder for a GCOFLA CRM. MyGCOFLA's customer module (phase 2) covers it. |
| [inventory-intake-workflow](https://github.com/michaelferrell87-tech/inventory-intake-workflow) | A reusable procedure and blank per-car checkpoint for assistants: read the vehicle invoice, match existing inventory, reconcile cost, update Lightspeed and Teams, coordinate the website. Files: WORKFLOW.md, TEAMS-AUTOMATION.md, AGENTS.md, CLAUDE.md, a checkpoint template. | MyGCOFLA's intake rules come from it: $200 prep per car unless a verified model override applies, no duplicate serials, costs, rows or listings, exact identifiers kept, sold history checked, nothing published until priced and verified. |
| [flask-python-boilerplate](https://github.com/michaelferrell87-tech/flask-python-boilerplate) | Vercel's stock Flask example, deployed on Vercel. | Not related. Listed only because it's visible. |

## Accounts and services

Names only. No passwords, keys, tokens or account numbers belong in this file or the repo; secrets
live in Vercel's environment settings and in each provider's own dashboard. "Unknown" means nobody
has said yet.

| Account or service | What MyGCOFLA uses it for | Owner or contact | Status |
|---|---|---|---|
| GitHub, `michaelferrell87-tech` | Code; the `mygcofla` repo | Michael. Joel (GitHub `joelferrell`) has a fork of Work-Hub and admin on ssp-crm. | Repo created Dec 8, `main` pushed |
| Claude GitHub app | Lets Claude Code push and open pull requests | Michael | Has access to `mygcofla` (Claude pushed to it Dec 8) |
| Vercel | Hosting, previews, cron; later Blob, Queues and AI Gateway | Michael; team "Michael Ferrell" | Project `mygcofla` created Dec 8 and building `main`; no env vars yet. Existing projects include `ssp` and the Amigo Desk site. |
| Neon | Postgres for the app (a branch per preview suggested) | Michael | Database not created yet |
| Microsoft 365 / Entra ID (gcofla.com) | Staff sign-in, once per device | Tenant admin: unknown | App registration needed (docs/ENTRA.md) |
| Microsoft Graph, SharePoint and Teams | Sold Inventory WITH DEQ and the commission workbook while they're still used; manuals; rental calendar | Michael's SharePoint work folder; workbook owners unknown | Stub; rows wait in the app |
| Lightspeed Retail (R-Series) | System of record for money, stock and sales. Read only in phase 1. | Michael (has the API client) | Real client written; needs credentials set in Vercel |
| QuoteMachine | Invoices and payments for term customers; its payments wait for confirmation | Unknown | Read later through a hook or the extension |
| Zapier | Glue between apps that have no API worth building against; each Zap reports to the journal | Michael's own account ($30 a month). | Not connected. Michael said don't connect or sign in yet. |
| GCR | Company website and its vehicle listings API (about $50 a month) for publish, update and delist | Caleb owes the API docs. John may drop GCR. | Fake adapter until the docs arrive |
| Motorcode 2.0 | QR owner records, being replaced by MyGCOFLA's owner record | Vendor | No contract going forward. A one-time export of owners and carts would help. |
| Floor plan: DLL, VGM, Kawasaki | Financed stock, curtailments, payoffs per cart | Unknown | Statements uploaded by hand for now |
| Club Car Links | Bulletins, warranty, registrations (2,000+ documents) | Dealer login | No API; the clerk gets a ready-to-paste prompt |
| MadJax Dealer Portal | Warranty registration | Unknown | No API known; same prompt |
| Eco Battery | Lithium pack registration within 60 days | Unknown | Deadline flagged on the warranty step |
| SCS Auto Express, Axiom | Warranty and service administration; Axiom gives prior authorization before a repair | Service writers | Phase 3 |
| Sheffield Financial | Finance programs (finance calculator on Amigo Desk) | Unknown | Phase 2 quotes |
| Intuit QuickBooks | Books, payroll, clock-in. Stays as is. | Unknown | Commission totals exported for payroll later |
| Work mail (CTI-hosted IMAP, michael@gcofla.com; the salesbc mailbox) | Vendor invoices, floor plan statements, warranty mail | Michael; Mailopoly is the mail client | Later phase. Phase 1 reads no mail. |
| HubSpot (Golf Cars of Louisiana) | Prospecting leads, past rental customers, open quotes | Michael | Connected Dec 2026; overlaps the phase 2 customer module |
| Google Drive, "Assistant Hub" | Shared context and handoffs for AI sessions (see CLAUDE.md) | Michael | In use |
| Claude (claude.ai, Claude Code) and ChatGPT Pro (Codex, "AMIGO") | Building the app | Michael | In use |

## Suggestions (Claude's, not decisions)

Each line is a recommendation for Michael to accept or drop. None of these is decided.

- **Secrets only in Vercel and Neon.** Keep env values in Vercel's settings (marked Sensitive) and
  the Neon dashboard, never in the repo, chat or docs. `.env.example` lists names only.
- **Keep CLAUDE.md current.** It already exists with the code rules; add each new rule there as
  it's decided, so every Claude Code session starts from the same rules.
- **Preview deploys per pull request, each with its own Neon branch,** so a preview can never touch
  live data (MySSP's previews could until Dec 5).
- **Tests in CI.** Add a GitHub Actions workflow that runs the type check, the 40 tests, the build
  and the size check on every pull request, and protect `main` so nothing merges red. There's no
  CI file yet.
- **Demo data stays.** PGlite in memory with seeded demo carts for local work and tests; Neon in
  production. `db:seed` already refuses production.
- **Roles as built.** Salesperson, manager, office (Alexis and Keelie confirm payments; Alexis
  approves commission), shop (Jordon for warranty), owner. Commission pages stay limited to Michael
  and the people he names.
- **Audit log on every approval.** The `audit_event` table exists. Make sure every approval
  (commission plans, weekly commission, payment confirmation, customer notices) writes who, what,
  when, old and new value.
- **Website adapter stays vendor-swappable** in case GCR is dropped. A new site plugs in behind the
  same publish, update and delist calls.
- **Claude Code automation.** Hooks: one that blocks edits to `.env*` files, one that runs the type
  check and tests before a session stops. Headless runs (`claude -p`) from GitHub Actions for review
  on pull requests or a nightly check. Each still needs a person to merge or deploy.
- **Phase 0 before go-live.** Count how many serials match across Lightspeed, the DEQ workbook and
  Motorcode at all four stores. Phase 1 trusts the serial, so mismatches get settled first.
- **Get a Motorcode export** of owners and carts while the account still works, so owner records
  don't start empty.
- **Lightspeed rate limits.** Copy by changed date, pause above 80% of the limit, refresh the token
  one request at a time (all from SSP).
- **Backups.** Turn on Neon's point-in-time restore before real data goes in.
- **One store first.** First real close on one cart with Alexis watching, then roll out store by
  store, with the old workbooks still written so nobody types anything twice.
- **Manuals and PDFs in Vercel Blob, never in git.** The Amigo Desk checkout passed 1 GB.
- **Dependency updates.** Turn on Dependabot for security fixes.

## Background and history

Work context only, gathered from the original plan doc (the "Golf Cars of Louisiana ERP plan (with
Tech Assist)" Claude Doc), Michael's earlier project notes and tonight's call.

**The company.** Golf Cars of Louisiana sells, services and rents golf carts and LSVs (Club Car,
HuntVe, Kawasaki and others) from four stores: Westlake (also the build hub), Bossier, Baton Rouge
and New Orleans. Michael Ferrell is CTO, based in Bossier with statewide work. John owns the
company and may drop GCR. Site managers: Eddie (Baton Rouge), Corey, Jacob and Kaitlyn. Site
managers also sell, so they see sales data. Alexis Sanders confirms payments and approves
commission; Keelie also confirms payments; Jordon Chargois handles warranty. Joel Ferrell has
admin on ssp-crm and keeps a fork of Work-Hub.

**Why this exists.** A cart's life crosses at least seven systems today (Lightspeed, QuoteMachine,
the DEQ and commission workbooks, Motorcode, the floor plan statements, Club Car Links, Amigo
Desk), and people, mostly Michael, carry every hand-off. The plan doc found:
- **Sold-car close:** the DEQ row, the commission line and the Motorcode transfer are three
  separate hand jobs, and each was missed at least once in November.
- **Quotes:** only at Michael's desk, because Lightspeed quoting needs its fixed PIN.
- **Intake:** invoices reconciled by hand across Lightspeed, Teams sheets and the website; carts
  sit unpriced.
- **Rentals:** the dispatch calendar and the tracker disagree.
- **Warranty:** claim tags, returns and denials tracked in mail.

**Earlier efforts and how each ties in:**
- **Commission and inventory automation** (Sold Inventory WITH DEQ, the commission workbook on
  SharePoint). DEQ tracks what sold and when, LSV tires, which floor plan to pay off, salesperson
  and GP, and Michael is open to rethinking it. His standing rule: every car reported sold gets its
  DEQ row and its owner transfer. Mark sold now does both in one press. Commission submissions are
  due Wednesday 1 PM, time corrections Thursday 9 AM. Commission stays private, and warranty stays
  separate from commission.
- **Work-Hub, Amigo and "Jarvis".** The vision: one linked, company-wide system that works on any
  phone (Android too), with buttons instead of checklists, a QR on every cart, and every repetitive
  dealer task automated (collections, AR, truck maintenance). An earlier direction was to replace
  Lightspeed and QuoteMachine outright. That changed on Dec 8: MyGCOFLA sits on top of Lightspeed.
  Intuit stays for books and payroll.
- **TechAssist and Amigo Service Desk.** Club Car manuals and parts manuals, a serial decoder for
  every Club Car line, cases, training videos, bulletins from Club Car Links, a planned Chrome
  extension to stay signed in to Links, the idea of a Bluetooth app for the CCDT diagnostic dongle,
  and Black and Gold training content. All of it lands in the phase 3 Service module.
- **Inventory intake workflow.** The intake rules in the repo above.
- **Rental administration portal.** Bookings confirmed only after a signed contract and insurance
  approval; per-cart QR with Send out, Receive back and Needs service; one confirmation per
  delivery-log photo rather than many. Phase 4.
- **Warranty and service admin.** Manufacturer references, SCS Auto Express, Axiom prior
  authorization. Phase 3.
- **Westlake build hub.** Build sheets, cosmetic specs, QC status, named owners. Becomes the prep,
  PDI and accessory stages per store, where only the assignee ticks a stage.
- **Remote quoting.** Lightspeed's fixed PIN ties quoting to a desk. Phase 2 makes quotes on a
  phone through the server connection under the salesperson's employee number, the way MySSP does.
- **MySSP.** The working proof of the stack and the rule structure.

**How tonight went (Dec 7 to 8).** Michael asked for an ERP in SSP's style with Tech Assist built
in, decided it sits on top of Lightspeed, named it MyGCOFLA and picked the sold-car close as phase
1. The app was built and tested the same night, then reshaped by his answers (listed under
"Decisions Michael made on Dec 8"). The repo and the Vercel project were created on Dec 8.
