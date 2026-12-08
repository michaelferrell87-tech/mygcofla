# MyGCOFLA plan

Copied from the plan doc (claude.ai artifact 5dTV9CiWWNV8L66Ux9CMkq, Dec 8, 2026). The doc is the living copy; this one is for agents working in the repo.

Golf Cars of Louisiana ERP plan (with Tech Assist)
 · 
Build one golf cart ERP for the four stores (Westlake, Bossier, Baton Rouge, New Orleans) on the MySSP pattern, with the serial number of each cart as the record everything hangs on, and Tech Assist moved in as the service module.
Phase 1 pick (widened Dec 8): MyGCOFLA replaces Motorcode. A unit register plus one press, Mark sold, does the Sold with DEQ row, the commission line, the payment status, the customer's own QR owner record, the website delist through the GCR API once the sale is confirmed, and the warranty form print with the maker's registration filled in or prompted for the clerk. Floor plan tracking per cart and one-step website listing from intake ship in the same phase.

As automatic as possible (Dec 8, Michael): every step the Lightspeed API, the website API or Zapier can carry runs on its own, and a person only confirms. Email (the CTI mailboxes and salesbc) waits for a later phase, so phase 1 takes PDFs by upload and reads no mail.

Lightspeed (decided Dec 8): the ERP sits on top of it. Lightspeed keeps money, stock counts and the books, and the ERP reads from it and writes to it through one server connection, as MySSP does.

Tech Assist: the Amigo Desk code (serial decoder, manuals and bulletins with citations, cases, parts, warranty) becomes the Service module of the same app, not a separate site.

Stack: the same base as MySSP (Next.js on Vercel, Neon Postgres, Vercel Blob, a Chrome extension for the steps that have no API), fixed where MySSP and Amigo Desk hurt: TypeScript, a real schema tool, Microsoft sign-in, background jobs, and one repository with no manuals or PDFs inside it. The repository and Vercel project are named mygcofla.

Michael set the phase 1 scope on Dec 8 and decided the Lightspeed question: the ERP sits on top of it. The other picks here are defaults while the questions at the end stay open.
Current state
A cart's life today crosses at least seven systems, and the hand-offs between them are done by people, mostly by Michael.
Tool
What it holds today
Hand steps around it
Lightspeed Retail (R-Series)
Inventory, customers, quotes, sales, work orders, 4 stores
Quotes need his computer and a fixed PIN; store transfers left half done (Brandon Johnson cart, -1 Bossier / +1 Baton Rouge); automated reads get 403
QuoteMachine extension
Invoices and payments from Lightspeed sales
Invoice made by hand per sale; voids must match Lightspeed
Sold Inventory WITH DEQ (SharePoint Excel)
What sold, when, GP, floor plan payoff, salesperson, LSV tires
Rows typed by hand; 3 of 11 November Bossier sales missing; Excel on the web blocked for edits, so macros
Commission workbook (SharePoint Excel)
Weekly commission tabs
Matched by hand to paid sales; formulas missing on rows; tax counted by mistake (Lucky Services)
Motorcode 2.0
Cart QR profile and owner
Ownership transfer per sold cart, by hand in Chrome; carts missing from Motorcode; data mismatches
DLL floor plan
Financed stock and payoffs
Payoff tracked in the DEQ sheet; D&A paperwork by hand
Club Car Links
Bulletins, warranty, registrations, 2,000+ documents
Sign-in each time; bulletins only there
Amigo Desk / Tech Assist (techassist-amigo on Vercel)
Diagnose with manual citations, serial decoder, cases, parts, warranty send, pilot CRM
Separate site and sign-in; code lives in two repos
HubSpot
Empty apart from samples
Records can't be added through the connector
Teams, SharePoint, Mailopoly mail
Rental calendar, prospect sheet, manuals, customer mail
Rental roster duplicated across tabs; mail is where most news arrives
The pains that repeat across channels:
Sold-car close: DEQ row, commission line and Motorcode transfer are three separate hand jobs, and each was found missed at least once in November.

Quotes: only at his desk, through the Lightspeed PIN.

Intake: invoices reconciled by hand across Lightspeed, Teams sheets and the website; carts sit unpriced (3 Bossier HuntVes, 2 Baton Rouge Onward Lifteds on Nov 23).

Rentals: the dispatch calendar and the tracker disagree (Covey Rise: 15 carts vs 5); fleet count changed from 45+ to 55+ to 61 engines.

Warranty: claim tags, returns and denials tracked in mail (Fibrebond $548 denied for paper tags).

What carries over from MySSP and Amigo Desk
MySSP proved the shape: staff work in our own app, and Lightspeed is updated behind them through one server connection. Amigo Desk proved the Tech Assist content. Both left lessons.
Keep
Why it worked
One server connection to Lightspeed, with each person's employee number put on quotes and work orders
Nobody types a Lightspeed PIN; the work still shows under the right person
A regular copy from Lightspeed into our database
Pages load fast and work on a phone without Lightspeed open
A Chrome extension only for steps Lightspeed has no API for ("Add Received To Inventory")
The rest of the app needs no extension
Name-and-PIN phone screens with no prices for shop roles
Techs and lot staff use it without seeing money
"To do in Lightspeed" list, numbered database steps, press-once keys, private customer links
Each fixed a real failure at SSP
Amigo's serial decoder, manual registry with page citations, bulletin scope by serial, warranty send
Hard-won content; it moves over as is
Work-Hub's queue journal (claim, before external, after external)
Safe pattern for Motorcode and other outside actions
Change
What hurt
TypeScript and a schema tool (Drizzle) instead of plain JS and raw SQL
MySSP is about 36,000 lines in 105 flat lib files; field names drift
Microsoft 365 sign-in for office staff, PIN only for shop phones
One shared admin key signs everyone in and out
Background jobs (Vercel Queues or Workflow) instead of one 15-minute cron doing everything
A slow step holds the whole copy; retries are hand-built
A separate preview database from day one
MySSP previews could change live tables until Dec 5
Manuals, PDFs and videos in Blob storage, not in git
The Amigo Desk checkout is over 1 GB (data 326 MB, public 512 MB)
One repository and one deploy
Amigo Desk code sits in WORK-DESK-CRM and builds from a Work-Hub branch
Records in Postgres, not encrypted JSON files in Blob
The pilot CRM can't be queried or reported on
Modules with their own folders and tests
One 4,400-line HTML template drives every Tech Assist tab
Rule and flow structure, carried from SSP
Michael asked on Dec 8 for the same rule structure and flow as SSP. This is read from the ssp-crm repo (544 commits), Work-Hub, WORK-DESK-CRM (Amigo Desk), inventory-intake-workflow and the channel history, and each row names where the pattern comes from.
Pattern
Where it comes from
How MyGCOFLA uses it
Status is worked out, not stored
SSP lib/orderstatus.js, its database view and a test that keeps both in step; lib/where.js
unitStatus() and dealStatus() computed from the unit plus its Lightspeed copy; one whereIs wording (label, who, next step, days sitting, slow) on every screen
Approve is a fixed run of checks
SSP app/api/orders/[id]/approve
Mark sold runs: signed in and linked to a Lightspeed employee, lock on the unit, Lightspeed sale re-read live, page not stale, serial and totals match, payment rule met, then the steps
Every outside action journaled before and after
Work-Hub queue: ready, claimed, complete, needs info, uncertain, recover
One journal table for Lightspeed, website, Zapier and Chrome steps; an unclear result stays pending and is never retried blindly
One key per save and a row version
SSP order, save and tap keys; Work-Hub revision check
One idempotency key and version per write, in one place instead of five
Read back after every write
SSP Lightspeed read-back and totals check
Each Lightspeed or website write is re-read and compared before the step shows done
Exception lists, not checklists
SSP stuck, stale, mismatch; To do in Lightspeed
Lists of units missing a DEQ row, still listed after sale, transfer pending, floor plan past term, payoff not cleared
Stages with owners
SSP production stages mapped to Lightspeed work order status; only the assignee ticks, admin ticks as by X for Y
Prep, PDI and accessory install per store, same tick rule
Stage timers
SSP slow flags
Days in each unit state, floor plan aging
Money corrections struck through, never deleted; event log
SSP
Same for price, cost and commission
Zapier hook with a hashed secret, every raw post kept and replayable, money counted once
SSP QuoteMachine hook
Template for every Zap into MyGCOFLA
Roles: production never sees prices; PIN with lockouts and an office code
SSP sign-in and roles
Shop roles never see money; PIN on shop phones, Microsoft sign-in in the office, roles scoped by store
Per-car checkpoint stages
inventory-intake-workflow
Unit board: identity, duplicate check, Lightspeed, commission, paperwork, transfer, public check
Intake rules: cost is invoice base plus $200 prep, counted once; LSV and HuntVe 4 Forward use the New Car tax class; payment alone does not make a DEQ row; offline is not delisted
inventory-intake-workflow
Written as rules in data, checked at intake and close
Serial decoder (369 Club Car prefixes), library of 3,022 documents, citation check
WORK-DESK-CRM
The Service module reuses them; the model year stays a separate checked field
Phone view with prices hidden, / search, one next-step button, customer approval link, integration health on the Staff screen
SSP screens
Same, with a QR scan opening the unit
Lightspeed limits to design around (from SSP): a quote is rewritten whole, since editing one line returns an error; work order lines can't be added by API, so they go to the note; Add Received To Inventory has no API, so the extension presses it; a sent PO is never added to; requests pause above 80% of the rate limit; token refresh runs one at a time; quoting needs the fixed PIN. SSP's Lightspeed client was cloned from GCOFLA's own in WORK-DESK-CRM, so that client and its store gate are the starting point.
What changes in the stack, and why
SSP or Amigo Desk today
MyGCOFLA
Why
Plain JavaScript, data in loose JSON columns
Strict TypeScript, Drizzle, real tables
Guarding JSON in every code path was SSP's biggest drag
Five separate repeat-and-retry mechanisms
One journal and one idempotency key
One place to look when a step fails
One 15-minute cron with a 240-second budget; one broken step stopped the whole copy
Vercel Queues or Workflow, each step isolated; cron only queues work; Lightspeed webhooks where offered, polling as fallback
A failure stays in its own step
Hard-coded to one store
Store id on every table from day one
Four stores
Rules in code and private runbooks
A rules table per store, edited on an admin screen and logged; commission rates visible only to Michael and whoever he names
Rules change without a deploy
AI worker drives one shared browser under one global lock
APIs first, locks per unit or per system; the extension only for steps with no API; AI for exceptions
Many units can close at once
Amigo Desk: one shared shop password, cases in Blob JSON, no database, 484 MB duplicated in git
Per-person sign-in, Postgres, one copy of the library in Blob
Know who did what; one source
Strong home-made tests with fakes for every system, but no CI
Keep the fakes; add GitHub Actions and a Neon branch per pull request
Every change is tested before it lands
Oversized files and many one-file re-audit commits
A folder per module, a size check, review on each pull request
Agent-built code stays readable
Hard-coded people and addresses (warranty desk, service managers)
Settings
Staff change
Modules
Twelve modules share one database, one sign-in and one cart record. Each cart's QR sticker opens its page, whoever scans it.
Module
What staff do there
Replaces or wraps
Phase
Units and intake
Every cart by full serial: model, year, color, power, battery, store, zone, status, cost, prep, floor plan line, photos. Invoice in, units out, QR sticker printed. Unpriced carts flagged
Intake by hand, Teams inventory sheets, serial look-ups in Lightspeed
1
Website listings
One press Publish from the unit record; price changes and the sold delist follow on their own, through a website adapter so the site vendor can change
GCR listings by hand
1
Sales close
Mark sold on a unit or deal: DEQ row, payment status, commission line, owner record, website delist, warranty print and registration prompt, floor plan payoff, each tracked to done
Sold with DEQ and commission workbooks, Motorcode, delisting by hand
1
Owners and QR
Each cart's QR opens its MyGCOFLA profile: owner, model, manual, service due, warranty, history. Store to customer and owner to owner transfers
Motorcode
1
Floor plan
Line per cart, days on floor, curtailments due, payoff due, sent and cleared, audit list by store
DLL statements read by hand, Motorcode's floor plan report
1
Quotes and deals
Build a quote on a phone from model, options and pricing rules; customer approves on a private link; Lightspeed quote and sale written behind it; trade-ins
Quotes at his desk with the PIN; Squire Creek-style order forms
2
Customers (CRM)
Accounts, contacts, fleets they own (by serial), leads and follow-ups, prospect list, state contract pricing flag
HubSpot (empty), Amigo's pilot CRM, prospecting sheet
2
Service and Tech Assist
Scan a serial: decoded vehicle, its manual, bulletins that apply, past cases. Diagnose with cited pages, log the case, open the work order, order parts
Amigo Desk's Tech Assist, Lightspeed work orders by hand
3
Warranty
Claim per failed part with claim number, plastic tag, photos, return shipment, credit or denial
Mail threads, yellow tags, Allied and Club Car return lists
3
Parts
Club Car OEM numbers (no CC- prefix, 4-prefix in parentheses), real part photos, bin and stock by store, reorder
Lightspeed parts clean-up by hand
4
Rentals
Fleet carts by serial; bookings, contracts, insurance, delivery and returns; QR Send out / Receive back / Needs service; rental commission
Rental calendar workbook, rental portal idea, Jarvis flow
4
Reporting
Owners dashboard: stock by store and age, gross profit, floor plan exposure and past term, services due, team stats, commissions, warranty dollars open, rental use
Hand-built sheets, weekly recaps, Motorcode's weekly report
1 onward
Key workflows, redesigned
Each flow starts from one press or one scan, and the ERP tracks every downstream step until it is done or flagged.
1. Sold-car close (phase 1)
Salesperson or Michael presses Mark sold on the unit and picks the customer; the ERP finds the Lightspeed sale by serial through the API.

The ERP checks the full serial against the sale line and the unit record. A mismatch stops the close and says which field.

Payment status: the deal reads unpaid, deposit, paid in full or financed, refreshed from Lightspeed payments every 15 minutes. QuoteMachine, check, ACH and lender funding are marked by a person, or by a Zapier step where the source has one. Confirmed means verified funds received in full (finance approval alone is not enough, per Michael on Dec 8), and that state drives the website delist and the commission.

DEQ: writes the Sold with DEQ row in its own table, and appends the same row to the workbook through Microsoft Graph while the workbook is still used.

Commission: drafts the line from the rules on file (flat $200 under $3,000 GP, battery add-on, 7% on rentals before tax and delivery, no rental commission for Maci, HuntVe not cut for a discount) and holds it as waiting on funds until the payment status reads confirmed.

Owner and QR (replaces Motorcode): the cart's MyGCOFLA profile moves from the store to the customer, with serial, model, manual, service due and warranty on it, opened by the same QR sticker. The owner's link prints with the warranty packet; emailing it to the customer comes with the email phase.

Website: once the sale is confirmed, the listing comes down through the website adapter (the GCR API today), and the result is logged. If the site refuses, the close shows still listed for a person to fix.

Warranty: prints the make's warranty form filled with owner, serial, model, sale date and store. Where the maker uses a dealer portal (MadJax Dealer Portal, Club Car Links), the clerk gets a prompt with every field ready to paste, and the step stays open until they mark it registered. Eco Battery lithium packs flag their 60-day registration window. No maker registration API is known; one would plug in behind the same step.

Floor plan: flags the payoff for the unit and tracks it as due, sent to bank, then cleared.

Zapier: carries any hop between apps that has a Zapier connector but no API worth building against, and each Zap reports back to the same journal.

The unit's page shows every step as done or what's missing. Weekly: commissions due Wednesday 1 PM are listed funded-only, ready to approve.

2. Intake and website listing (phase 1)
A vendor invoice PDF (Club Car, HuntVe) is uploaded; the ERP reads invoice number, serials, models and cost. Reading it straight from the mailbox waits for the email phase.

Each serial becomes a unit at the receiving store, matched to the Lightspeed item through the API; duplicates and serial typos are caught at the door.

Prep cost is added to cost where it applies, and the floor plan line is attached (flow 3).

The unit's QR sticker prints from MyGCOFLA at intake.

Put on the website: once a unit has a price and photos, one press, Publish, sends year, make, model, color, seats, power, battery, price and photos from the unit record to the site through the website adapter. Photos are taken on a phone from the unit's page. Price changes and the sold delist follow on their own.

Until it has a price, the unit stays on the site manager's unpriced list.

3. Floor plan per cart (phase 1)
Each floor-planned unit carries its line: lender (DLL Finance today), transaction number, floor date, financed amount, interest start date and rate (for example 1-month Term SOFR plus 4.50%), the curtailment schedule and the payoff.

Source: DLL's Consolidated Transaction Document PDF is uploaded and read, and each line is matched to its unit by serial. Reading it straight from salesbc's mail waits for the email phase.

The unit's page and the owners' report show days on floor, days until interest starts, the next curtailment and its amount, and units past term (what Motorcode's weekly report shows today).

On a sale the payoff goes due, then sent to bank, then cleared, because DLL's Sent to Bank means scheduled, not paid.

For a QuikTrak audit, the ERP lists every floored serial by store and where it sits.

Another lender (the Kawasaki floor plan pages in the ops doc) uses the same line once named.

4. Quote to deal (phase 2)
On a phone: pick a unit in stock or a build (model, seats, color, seat style, top, wheels, battery), add accessories and trade-in.

Price comes from the pricing rules (Club Car list, discount, freight and prep by seats, specialty fees), with GP shown to managers only.

Save makes the Lightspeed quote through the server connection, under the salesperson's employee number. No PIN.

The customer gets a private link to approve; approval turns it into a deal with a deposit record, and the unit is held.

5. Service with Tech Assist (phase 3)
Scan the cart's QR or type its serial; the decoder names the vehicle and its manual.

The case opens with the cart's history, bulletins that apply to that serial range, and past cases with the same fault.

Diagnose gives steps with cited manual pages; refused when the page can't be trusted.

Parts from the illustrated parts list go on the work order; the work order syncs to Lightspeed.

A warranty part opens a claim: claim number, plastic tag printed, photos, return pallet, then credit or denial.

6. Rental out and back (phase 4)
A booking reserves fleet carts by serial, with contract and insurance attached.

Delivery staff scan each cart to Send out, and again to Receive back with hours and damage photos; Needs service opens a case.

The dispatch calendar is drawn from the bookings, so the calendar and the count can't disagree.

Recommended stack and integrations
Keep MySSP's base so the team builds on what it knows, and fix the five things that hurt.
Layer
Pick
Same as MySSP?
Why
App
Next.js (App Router) on Vercel, TypeScript
Next.js yes; TypeScript new
Typed fields stop drift between the unit, deal and commission records
Database
Neon Postgres, Drizzle schema and migrations, pgvector for manual search
Neon yes; Drizzle new
Real tables for reports; manual pages searchable by meaning beside serial and code filters
Files
Vercel Blob (private store) for manuals, PDFs, videos, photos
Yes, but data leaves git
Keeps the repo small; signed links per role
Sign-in
Microsoft 365 (Entra) for office staff; name and PIN on shop phones
New
gcofla.com accounts already exist; one admin key no longer signs everyone
Background work
Vercel Queues or Workflow for Lightspeed copy, Graph writes, website and Zapier jobs (mail parsing in the email phase); cron only to start them
New
Each job retries on its own; one slow step doesn't hold the rest
Outside actions
Work-Hub's queue journal (claim, before external, after external) for Motorcode, QuoteMachine and Lightspeed screen steps
From Work-Hub
No double transfers; uncertain results are checked before any retry
Browser steps
One Chrome extension (side panel) for Lightspeed "Add Received To Inventory", Motorcode 2.0, QuoteMachine reads, Club Car Links bulletins
MySSP extension pattern
Only the steps with no API
AI
Vercel AI Gateway, Claude models, with Amigo's citation check kept
Amigo yes
One bill and model routing; answers refused when the page can't be cited
Tests
Node test runner plus Playwright on preview, with fake Lightspeed and Graph
Yes
MySSP's fakes carry over
System
How the ERP talks to it
Direction
Lightspeed Retail
OAuth API, one company connection; copy every 15 minutes (items, serials, sales, payments, work orders, transfers); writes quotes, sales lines, customers, work orders with the person's employee number
Both
Website (GCR now, swappable)
Website adapter. Today: GCR's vehicle listings API (flat $50 a month for all locations, docs promised by Caleb) to publish, update and delist. A later site plugs into the same adapter
ERP to site
Zapier
Glue for app-to-app hops with no API worth building; each Zap calls the ERP's own endpoint so every step lands in the journal
Both
Motorcode 2.0
Retired by the owner record and QR. During the switch: one export of owners and carts, and queued Chrome transfers only for stickers that still open Motorcode
Read once, then off
Maker warranty portals (MadJax Dealer Portal, Club Car Links)
No API known; the ERP fills a clerk prompt with every field and the clerk marks it registered
Prompt
QuoteMachine
Extension reads invoices and payments, as planned for MySSP; invoice creation stays a press in QuoteMachine until an API exists
Mostly read
SharePoint and Excel
Microsoft Graph, Sites.Selected; appends DEQ and commission rows while the workbooks are still used, then becomes an export
ERP to M365
DLL floor plan
Statement PDF uploaded and read in phase 1; a portal export instead if DLL offers one
Read
Mail (CTI mailboxes, salesbc)
Later phase, per Michael: vendor invoices, DLL statements and warranty mail read into the right record; sending only on a press
Later
Intuit (books, payroll)
Left as is; commission totals exported for payroll
Export
Data model sketch
The unit (one cart, one full serial) is the center; deals, cases, rentals and transfers all point at it.
Table
Key fields
Links to
store
Westlake, Bossier, Baton Rouge, New Orleans; Lightspeed shop id
units, people
unit
full serial (unique), make, model, year, seats, power, battery, color, status (in stock, held, sold, rental fleet, loaner, service), zone, cost, prep cost, price, photos, Lightspeed item id, QR code, old Motorcode profile id
store, intake, deal, floor plan line, listing
intake
vendor, invoice number, invoice PDF, date, lines
units
floorplan_line
lender, account, transaction number, floor date, financed amount, interest start, rate, curtailment schedule, payoff state (due, sent to bank, cleared), cleared date
unit
listing
website, outside listing id, state (draft, live, delisted), price and photos sent, last sync, last error
unit, website_adapter
website_adapter
name (GCR today), what it supports (publish, update, delist, photos); keys kept in Vercel, never in the database
listings
customer / contact
name, type (retail, course, apartment, government, school, wholesaler), state contract flag, Lightspeed customer id
deals, owned units, cases, rentals
owner_record
serial, owner, from, to, date, state (queued, done, failed), journal
unit, customer
qr_code
code printed on the sticker, printed date, unit
unit
deal
quote number, Lightspeed sale id, QuoteMachine invoice, salesperson, status (quote, approved, sold, confirmed, voided), payment status (unpaid, deposit, paid, financed), trade-in
units (lines), customer, payments
payment
source (Lightspeed, QuoteMachine, check, ACH, finance), amount, date, state (pending, cleared)
deal
deq_entry
sale date, GP, LSV tires, floor plan to pay, salesperson
deal, unit
commission_line
person, rule applied, base, amount, week, state (waiting on funds, ready, approved, paid)
deal or rental
warranty_registration
make, form printed, portal, fields sent, registered by, date, deadline (Eco Battery 60 days)
unit, owner
service_case
complaint, fault codes, decoded vehicle, manual pages cited, outcome
unit, customer, work order
work_order
Lightspeed work order id, labor, parts lines, status
service case
warranty_claim
claim number, part, tag printed, photos, return shipment, credit or denial
work order, unit
part
OEM number, description, photo, store stock, bin
work order lines
rental_booking
dates, carts, delivery, contract, insurance, rate
units, customer
rental_event
send out, receive back, needs service, hours, photos
booking, unit
library_doc
manual or bulletin, number, edition, serial range, page text, embedding
service cases
job / journal
outside action (Lightspeed, website, Zapier, Chrome), state, before and after external results
any record
audit_event
who, what, when, old and new value
any record
Phased roadmap
The phases come in order of where time is lost today. No phase has a date yet: each one starts when the gate before it is met.
Why phase 1 is the sold-car close, widened. Every sold cart today means the same facts typed into Lightspeed, the DEQ sheet, the commission workbook, Motorcode and the website, and the commission rules live in people's heads. One press that writes all of it, takes the cart off the site once the sale is confirmed and starts the warranty registration is the biggest daily saving. Dropping Motorcode and keeping floor plan aging in the same app also removes a bill and a second place to look. It turns your standing rule (every car reported sold gets its DEQ row and transfer in the same job) into something the app does.
What phase 1 leaves out on purpose. Email: per Michael on Dec 8, reading the CTI mailboxes and salesbc comes in a later phase, so phase 1 takes invoice and floor plan PDFs by upload. Quotes, the customer record and service stay where they are until phase 1 has closed real sales. Lightspeed stays the place money and stock counts live, and phase 1 reads it through the API and writes nothing back.
Phase 0 is the real risk check. If serial numbers don't line up between Lightspeed, the DEQ sheets and Motorcode, nothing after it is trustworthy, so it gets its own gate.
Risks
Risk
Effect
What we do about it
Lightspeed's API gaps and request limits
Some steps (receive to inventory) can't be done by API; big copies get throttled
Extension for those steps; incremental copy by changed date; To do in Lightspeed list as at SSP
Serials in Lightspeed may not be on every unit or sale line
The unit register can't match sales by serial
Phase 0 reads all four stores' units and reports how many match before anything is built on it
Leaving Motorcode
Stickers on carts may open motorcode.com; owners lose their profile
Ask Motorcode whether stickers can be repointed and get an export before the contract ends; otherwise print our own QR at intake and at the next service
GCR's API may not publish or delist
One-step listing and the sold delist stay manual
Read the docs before building; the adapter keeps the site swappable; every close checks still listed
Floor plan statements vary in layout
Wrong amounts or dates on a line
Match by serial, show the source page beside the line, a person confirms new lines
Zapier steps nobody owns
Hidden failures
Every Zap reports to the ERP journal; a list of Zaps lives in the repo
Dirty starting data (duplicate stickers, serial typos, two roster tabs)
Wrong counts on day one
Import by exact serial, list conflicts for a person to settle, never merge silently
Double entry during the switch
Staff do the work twice and stop using it
Phase 1 writes the old workbooks for them, so nothing is typed twice
Commission and pay data seen by the wrong people
Privacy and trust
Commission pages only for Michael and whoever he names; shop roles never see money
AI answer cost and wrong answers in service
Bills grow; a tech follows a bad step
Model routing by depth, request caps, citation check kept, cases record what helped
One builder, built with AI agents
Knowledge sits with Michael
One repo, README per module, tests that run on every preview, handoffs into the Assistant Hub
Cloud Claude sessions can't reach Lightspeed directly (proxy refuses it)
Agents can't check live data while building
All Lightspeed reads run inside the app; agents read the app's copy
Open questions for Michael
The first three are answered. The next six decide how much of phase 1 runs on its own; the defaults used for the rest are in brackets.
Lightspeed: decided Dec 8, sit on top of it. Lightspeed stays the system of record for money, stock counts and the books; phase 5 only moves any hand steps still left in it into the app.

Phase 1: decided Dec 8. Replace Motorcode, sold-car close with DEQ, payment status, website delist and listing, warranty print and registration, floor plan per cart; as automatic as possible; email later.

Name: MyGCOFLA, decided Dec 8. Its web address is still open.

GCR API: can you or Joel ask Caleb for the vehicle listings API docs and turn on the $50 a month access? The docs decide whether it can create listings with photos and delist, or only read.

Motorcode: do the QR stickers on the carts open motorcode.com links, and when does the contract end? Will Motorcode repoint the stickers or export owners and carts, and is the 400 Decal Print Package on Drive our own decals?

Warranty: which form prints for each make, and how do HuntVe and the battery makers register?

Floor plan: is DLL the only lender, or is there a Kawasaki floor plan too? Can DLL's portal export the statement, or do we upload the emailed PDF?

Payment status: which sources count as confirmed (paid in full, finance approved), and who marks checks and ACH?

Zapier: is there a company Zapier account and plan, or do we start one?

Who uses it: staff at the four stores only, or customers and renters too? [Staff, plus private customer links for quote approval and rental contracts.]

Tech Assist: built in as the Service module, or its own app linked in? [Built in, moving the Amigo Desk code over.]

Stack: same as MySSP or something else? [Same base, with TypeScript, Drizzle, Microsoft sign-in, background jobs, one repo.]

Lightspeed account: are the four stores four shops in one Lightspeed account, and are carts set up as serialized items?

Sold with DEQ: which columns does John or accounting actually use, and can the workbook become a report from the ERP after phase 1?

Commission rules: who approves the weekly list before payroll, and are the rules in this doc complete?

QuoteMachine: keep it for invoicing, or let the ERP invoice once it holds the deals?

Sign-in: does every staff member have a gcofla.com Microsoft account, or do lot and shop staff need PINs only?

Budget: monthly ceiling for hosting, AI, the GCR API and Zapier, so limits are set to it?


