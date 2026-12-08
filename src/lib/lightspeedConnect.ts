// Connect Lightspeed: an owner presses Connect, signs in to Golf Cars' Lightspeed and approves
// read-only access; Lightspeed sends them back to /api/lightspeed/callback with a code, which is
// traded for the tokens. Ported from MySSP's app/api/lightspeed/connect and callback.
//
// The press is remembered on the server for 10 minutes by its random state (single use), with the
// PKCE verifier, so the callback works even if the browser drops a cookie.

import { createHash, randomBytes } from "node:crypto";
import { lt, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { lightspeedConnection, oauthStates } from "@/db/schema";
import type { Actor } from "./auth";
import { seal } from "./sealed";
import { API_URL, AUTH_URL, tokenRequest as realTokenRequest, type TokenRequest } from "@/adapters/lightspeed/tokens";

// Read only: phase 1 never writes to Lightspeed. Shops and employees come with the account.
// LIGHTSPEED_SCOPE in Vercel overrides this if Lightspeed asks for something else.
export const DEFAULT_SCOPES = ["employee:register_read", "employee:inventory_read", "employee:customers_read"];
export const scopes = () => (process.env.LIGHTSPEED_SCOPE || DEFAULT_SCOPES.join(" ")).trim();
const LIFE_MS = 10 * 60_000;

export const canConnect = (a: Actor | null) => a?.role === "owner";

export async function beginConnect(db: Db, actor: Actor | null): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  if (!canConnect(actor)) return { ok: false, message: "Only an owner connects Lightspeed." };
  if (!process.env.LIGHTSPEED_CLIENT_ID || !process.env.LIGHTSPEED_CLIENT_SECRET) return { ok: false, message: "The Lightspeed API client isn't set in Vercel yet (LIGHTSPEED_CLIENT_ID and LIGHTSPEED_CLIENT_SECRET)." };
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(64).toString("base64url");
  await db.delete(oauthStates).where(lt(oauthStates.created, new Date(Date.now() - LIFE_MS)));
  await db.insert(oauthStates).values({ state, verifier, personId: actor!.id });
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    response_type: "code", client_id: process.env.LIGHTSPEED_CLIENT_ID, scope: scopes(), state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
  }).toString();
  return { ok: true, url: url.href };
}

type Finish = { code: string | null; state: string | null; error?: string | null };

export async function finishConnect(db: Db, q: Finish, deps: { tokenRequest?: TokenRequest; fetchFn?: typeof fetch } = {}): Promise<{ ok: boolean; message: string }> {
  const tokenRequest = deps.tokenRequest ?? realTokenRequest, fetchFn = deps.fetchFn ?? fetch;
  if (q.error) return { ok: false, message: "Lightspeed access wasn't granted." };
  if (!q.code || q.code.length > 2048 || !q.state || q.state.length > 200) return { ok: false, message: "Lightspeed didn't send a code back. Press Connect again." };
  const [saved] = await db.delete(oauthStates).where(eq(oauthStates.state, q.state)).returning();
  if (!saved || Date.now() - saved.created.getTime() > LIFE_MS) return { ok: false, message: "That Connect press expired (over 10 minutes) or was already used. Press Connect again." };
  let tokens;
  try { tokens = await tokenRequest({ grant_type: "authorization_code", code: q.code, code_verifier: saved.verifier }); }
  catch (e) { return { ok: false, message: (e as Error).message }; }
  if (!tokens.refresh_token) return { ok: false, message: "Lightspeed's answer had no refresh token. Nothing was saved." };

  const r = await fetchFn(`${API_URL}Account.json`, { headers: { Authorization: `Bearer ${tokens.access_token}`, Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) return { ok: false, message: `Lightspeed's account lookup failed (${r.status}). Nothing was saved.` };
  const body = (await r.json()) as { Account?: { accountID?: string; name?: string } | { accountID?: string; name?: string }[] };
  const account = Array.isArray(body.Account) ? body.Account[0] : body.Account;
  if (!account?.accountID) return { ok: false, message: "Lightspeed didn't say which account this is. Nothing was saved." };
  const expected = process.env.LIGHTSPEED_ACCOUNT_ID;
  if (expected && String(account.accountID) !== expected) {
    return { ok: false, message: `That Lightspeed login is for ${account.name || `account ${account.accountID}`}, not Golf Cars of Louisiana. Nothing was saved. Sign in to the Golf Cars account and press Connect again.` };
  }
  const accountId = String(account.accountID);
  const row = {
    accountName: account.name ?? "", refreshToken: seal(tokens.refresh_token), accessToken: seal(tokens.access_token),
    expiresAt: new Date(Date.now() + Number(tokens.expires_in ?? 3600) * 1000), scope: tokens.scope ?? scopes(), connectedBy: saved.personId, connectedAt: new Date(),
  };
  // One company connection: a new one replaces any earlier account's.
  await db.transaction(async (tx) => {
    await tx.delete(lightspeedConnection);
    await tx.insert(lightspeedConnection).values({ accountId, ...row });
  });
  return { ok: true, message: `Connected to Lightspeed (${account.name || `account ${accountId}`}), read only.` };
}

export async function connectionStatus(db: Db) {
  const [c] = await db.select({ accountId: lightspeedConnection.accountId, accountName: lightspeedConnection.accountName, scope: lightspeedConnection.scope, connectedAt: lightspeedConnection.connectedAt, connectedBy: lightspeedConnection.connectedBy }).from(lightspeedConnection).limit(1);
  return c ?? null;
}
