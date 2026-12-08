# MyGCOFLA

Picking this up? Start with [HANDOFF.md](HANDOFF.md).

Phase 1: the sold-car close for Golf Cars of Louisiana, on top of Lightspeed.

Press **Mark sold** on a cart and MyGCOFLA checks the Lightspeed sale (serial, customer, totals,
store, salesperson), then: writes the Sold with DEQ row, drafts the commission line, moves the owner
record and QR to the customer, sets the floor plan payoff due, sets up warranty registration with the
form ready to print, and takes the cart off the website once payment is confirmed. Every step shows as
done, waiting or a problem on the cart's page and on the home page's exception list.

Also in phase 1: receiving a vendor invoice into carts with QR stickers, one-press website listing,
payment marking (checks, ACH, QuoteMachine, lender funding, or by Zap; a sale counts as paid only once verified funds are received), and the floor plan per cart.

## Stack
Next.js 16 (App Router) · React 19 · TypeScript · Drizzle ORM · Neon Postgres (PGlite in memory with
demo data when `DATABASE_URL` is unset) · Vitest · Vercel (cron every 15 minutes).

## Layout
- `src/db` schema, client, demo seed · `drizzle/` migrations
- `src/adapters` Lightspeed (R-Series), website (GCR stub, fake), DEQ workbook (Graph stub, fake), Zapier secret check
- `src/lib` the close, status, commission, floor plan, owners and QR, warranty, intake, listing, payments, exceptions, journal
- `app/` screens, server actions, API routes (`/api/units/[id]/mark-sold`, `/api/zapier/[hook]`, `/api/cron/sync`, `/api/health`)
- `docs/` plan, open questions, Zaps

## Environment
See `.env.example`. Nothing outside is needed to run it locally: `AUTH_MODE=dev npm run dev`.
