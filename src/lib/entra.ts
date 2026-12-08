// Microsoft (Entra ID) sign-in for gcofla.com accounts: authorization code with PKCE, ID token checked
// against Microsoft's keys, the company tenant only. Needs an app registration in the company's
// Microsoft 365 tenant (docs/ENTRA.md): ENTRA_TENANT_ID, ENTRA_CLIENT_ID, ENTRA_CLIENT_SECRET.

import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export const ALLOWED_DOMAIN = "gcofla.com";

export type EntraConfig = { tenantId: string; clientId: string; clientSecret: string; redirectUri: string };

export function entraConfig(appUrl: string): EntraConfig | null {
  const { ENTRA_TENANT_ID: tenantId, ENTRA_CLIENT_ID: clientId, ENTRA_CLIENT_SECRET: clientSecret } = process.env;
  if (!tenantId || !clientId || !clientSecret) return null;
  return { tenantId, clientId, clientSecret, redirectUri: `${appUrl}/api/auth/callback` };
}

const b64url = (b: Buffer) => b.toString("base64url");
export const randomToken = () => b64url(randomBytes(32));
export const challengeFor = (verifier: string) => b64url(createHash("sha256").update(verifier).digest());

export function authorizeUrl(c: EntraConfig, state: string, verifier: string, nonce: string): string {
  const u = new URL(`https://login.microsoftonline.com/${c.tenantId}/oauth2/v2.0/authorize`);
  u.search = new URLSearchParams({
    client_id: c.clientId, response_type: "code", redirect_uri: c.redirectUri, response_mode: "query",
    scope: "openid profile email", state, nonce, code_challenge: challengeFor(verifier), code_challenge_method: "S256",
    domain_hint: ALLOWED_DOMAIN,
  }).toString();
  return u.toString();
}

export async function redeemCode(c: EntraConfig, code: string, verifier: string): Promise<string> {
  const res = await fetch(`https://login.microsoftonline.com/${c.tenantId}/oauth2/v2.0/token`, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, grant_type: "authorization_code", code, redirect_uri: c.redirectUri, code_verifier: verifier, scope: "openid profile email" }),
  });
  const body = (await res.json().catch(() => ({}))) as { id_token?: string; error_description?: string };
  if (!res.ok || !body.id_token) throw new Error(body.error_description?.split("\r\n")[0] ?? `Microsoft answered ${res.status}`);
  return body.id_token;
}

const jwks = new Map<string, JWTVerifyGetKey>();
const keysFor = (tenantId: string) => {
  if (!jwks.has(tenantId)) jwks.set(tenantId, createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`)));
  return jwks.get(tenantId)!;
};

export type SignedInUser = { email: string; name: string; oid: string };

// Checks the ID token and that it is a gcofla.com account in the company tenant. Throws with a plain
// reason otherwise. keys is injectable for tests.
export async function checkIdToken(c: Pick<EntraConfig, "tenantId" | "clientId">, idToken: string, nonce: string, keys: JWTVerifyGetKey = keysFor(c.tenantId)): Promise<SignedInUser> {
  const { payload } = await jwtVerify(idToken, keys, { issuer: `https://login.microsoftonline.com/${c.tenantId}/v2.0`, audience: c.clientId });
  if (payload.nonce !== nonce) throw new Error("The sign-in didn't match this browser. Try again.");
  if (payload.tid !== c.tenantId) throw new Error("That account isn't in the company's Microsoft tenant.");
  const email = String(payload.preferred_username ?? payload.email ?? "").toLowerCase();
  if (!email.endsWith(`@${ALLOWED_DOMAIN}`)) throw new Error(`Sign in with your ${ALLOWED_DOMAIN} account.`);
  return { email, name: String(payload.name ?? email), oid: String(payload.oid ?? "") };
}
