# Lightspeed connection (read only)

MyGCOFLA reads Golf Cars of Louisiana's Lightspeed Retail (R-Series) account: sales by serial for
Mark sold, the shop list for the four stores, and the employee list for staff. Phase 1 never writes
to Lightspeed.

## One-time setup

1. **API client.** In Lightspeed's developer portal, register a client named MyGCOFLA with the
   redirect URI `https://mygcofla.vercel.app/api/lightspeed/callback` (or `<APP_URL>/api/lightspeed/callback`).
   Use a client of its own rather than Amigo Desk's: a client has one redirect URI, and a second
   app connecting with the same client could end the other's sign-in.
2. **Vercel, Production only:** `LIGHTSPEED_CLIENT_ID`, `LIGHTSPEED_CLIENT_SECRET` (Sensitive), and
   `TOKEN_KEY` (32+ random characters, Sensitive; never change it once set). Optional:
   `LIGHTSPEED_ACCOUNT_ID` to refuse any other account, `LIGHTSPEED_SCOPE` to change the scopes.
   Previews get none of these, so they keep the fake Lightspeed and demo data.
3. **Connect.** An owner opens the Lightspeed screen (`/lightspeed`), presses Connect Lightspeed,
   signs in to the Golf Cars account and approves.
4. **Read the lists.** Press "Read shops and employees from Lightspeed". The four stores are
   matched to shops by name; staff already in MyGCOFLA are linked to their employee by email; the
   rest are listed for an owner to add with a role.

## Scopes

Default, read only: `employee:register_read` (sales), `employee:inventory_read` (items and serials),
`employee:customers_read` (customers). If Lightspeed refuses the shop or employee list (403), the
screen says so; `employee:admin_shops` and `employee:admin_employees` would cover them, but those
scopes also allow edits, so adding them is Michael's call. MyGCOFLA has no code that writes either way.

## How the sign-in is kept

Lightspeed issues a new refresh token at every renewal and the old one stops working, so the tokens
can't live in an env var. They are kept in `lightspeed_connection`, sealed with `TOKEN_KEY`
(`src/lib/sealed.ts`). A renewal is written only where the row still holds the refresh token it was
made from, so two servers renewing at once can't overwrite each other; the one that loses uses the
winner's token (`src/adapters/lightspeed/tokens.ts`, ported from MySSP's `lib/ls/http.js`).

If the screen says the sign-in expired or can't be opened, an owner presses Connect again.
