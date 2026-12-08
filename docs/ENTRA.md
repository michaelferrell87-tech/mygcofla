# Microsoft sign-in (Entra app registration)

Everyone signs in once per device with their gcofla.com Microsoft account, then uses a MyGCOFLA PIN
every day. Lightspeed's API doesn't expose employee PINs, so MyGCOFLA keeps its own; people can
choose the same digits they use in Lightspeed. Five wrong PINs in a row clear the PIN and the person
signs in with Microsoft again.

## One-time setup (a Microsoft 365 admin at Golf Cars of Louisiana)

1. Entra admin center → App registrations → New registration.
   - Name: MyGCOFLA
   - Supported account types: accounts in this organizational directory only (single tenant)
   - Redirect URI (Web): `<APP_URL>/api/auth/callback`, e.g. `https://mygcofla.vercel.app/api/auth/callback`
2. Copy the Application (client) ID and Directory (tenant) ID into Vercel as `ENTRA_CLIENT_ID` and
   `ENTRA_TENANT_ID`.
3. Certificates & secrets → New client secret. Put the value in Vercel as `ENTRA_CLIENT_SECRET`.
4. API permissions: the defaults (`openid`, `profile`, `email`, `User.Read` delegated) are all it
   asks for. No admin consent for anything else.
5. In Vercel also set `SESSION_SECRET` (32+ random characters), `APP_URL`, and `OWNER_EMAILS`
   (michael@gcofla.com), and leave `AUTH_MODE` unset in production.

## What the app checks

- The ID token's issuer is this tenant, its audience is this app, `tid` matches, and the nonce and
  PKCE verifier match the ones it set.
- The email ends in `@gcofla.com` and belongs to an active person in MyGCOFLA (or is in
  `OWNER_EMAILS`, which makes an owner on first sign-in).
- A person's Microsoft account is pinned on first sign-in; a different account with the same email
  is refused.
