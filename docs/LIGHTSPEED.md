# Lightspeed connection (read only)

MyGCOFLA reads Golf Cars of Louisiana's Lightspeed Retail (R-Series) account: sales by serial for
Mark sold, the shop list for the four stores, and the employee list for staff. Phase 1 never writes
to Lightspeed.

## One-time setup

1. **API client.** Register a client at https://cloud.lightspeedapp.com/oauth/register.php:
   Integration Name `MyGCOFLA`, Website `https://mygcofla.vercel.app`, Redirect URI
   `https://mygcofla.vercel.app/api/lightspeed/callback` (or `<APP_URL>/api/lightspeed/callback`),
   a contact name and email (phone is optional), then tick the Terms of Service and press Register
   API Client. The next page shows the client ID and the client secret; the secret is shown once.
   Lightspeed allows one API client per integration. Use a client of its own rather than Amigo
   Desk's: a client has one redirect URI, and a second app connecting with the same client could
   end the other's sign-in.
2. **Vercel, Production only:** `LIGHTSPEED_CLIENT_ID`, `LIGHTSPEED_CLIENT_SECRET` (Sensitive), and
   `TOKEN_KEY` (32+ random characters, Sensitive; never change it once set). Optional:
   `LIGHTSPEED_ACCOUNT_ID` to refuse any other account, `LIGHTSPEED_SCOPE` to change the scopes.
   Previews get none of these, so they keep the fake Lightspeed and demo data. Production never
   uses the fake: until an owner connects, the home page and `/api/health` say which piece is
   missing ("client not set", "token key not set" or "not connected"), and a close stops at its
   Lightspeed check instead of finding a demo sale.
3. **Connect.** An owner opens the Lightspeed screen (`/lightspeed`), presses Connect Lightspeed,
   signs in to the Golf Cars account and approves.
4. **Read the lists, then link the stores.** Press "Read shops and employees from Lightspeed".
   Each store that has no shop yet is linked to the shop whose name matches; staff already in
   MyGCOFLA are linked to their employee by email; the rest are listed for an owner to add with a
   role. A store whose name matches no shop, or more than one, is left unlinked and the screen
   says so. Pick its shop in the Stores table: the list there is read live from Lightspeed each
   time the screen opens (it isn't stored), archived shops aren't offered, and a shop another store
   holds is refused. "Not linked" clears a store's shop. If Lightspeed won't give the shop list
   under read-only access, type each store's Lightspeed shop number instead (digits only). A read
   only fills stores with no shop, so reading again keeps an owner's pick. Every change is in the
   audit log (`lightspeed_shop_set`, with how: picked, typed or name match). Until a store has its
   shop, Mark sold can't check that a sale was rung up at that store, so link all four before the
   first real close. The checklist at the top of the screen shows what is left.

## Scopes

Default, read only: `employee:register_read` (sales), `employee:inventory_read` (items and serials),
`employee:customers_read` (customers). If Lightspeed refuses the shop list (403), no scope is added:
the screen asks an owner to type each store's shop number instead (`employee:admin_shops` would
cover the list but also allows edits, and isn't approved). If it refuses the employee list (403),
the screen says Michael approved one extra permission for it, `employee:admin_employees`, and to ask
Claude to add it, then press Connect again and read the lists again. MyGCOFLA has no code that
writes to Lightspeed either way.

Michael decided on Dec 8: if the employee list is refused, add `employee:admin_employees` only. Set
`LIGHTSPEED_SCOPE` in Vercel to `employee:register_read employee:inventory_read employee:customers_read
employee:admin_employees`, redeploy, and press Connect again so Lightspeed asks for the new scope.
Not approved: `employee:admin_shops`, `employee:admin_purchases`, `employee:all`.

At the first connect, also check that reading one real sale works under these scopes: the sale read
asks for its lines, items, customer and each payment's type. If Lightspeed refuses it, Mark sold
can't read sales, and which extra scope to allow is Michael's call.

## How the sign-in is kept

Lightspeed issues a new refresh token at every renewal and the old one stops working, so the tokens
can't live in an env var. They are kept in `lightspeed_connection`, sealed with `TOKEN_KEY`
(`src/lib/sealed.ts`). A renewal is written only where the row still holds the refresh token it was
made from, so two servers renewing at once can't overwrite each other; the one that loses uses the
winner's token (`src/adapters/lightspeed/tokens.ts`, ported from MySSP's `lib/ls/http.js`).

If the screen says the sign-in expired or can't be opened, an owner presses Connect again.
