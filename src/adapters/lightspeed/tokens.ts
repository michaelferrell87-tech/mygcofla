// The Lightspeed sign-in: where the tokens live and how they are renewed. Ported from MySSP's
// lib/ls/http.js. Lightspeed issues a new refresh token at every renewal and the old one stops
// working, so the tokens live in the database (sealed) and every server reads them from there:
//   - calls on one server share one renewal;
//   - a renewal is written only if the row still holds the refresh token it was made from, so two
//     servers can't overwrite each other; the loser uses the winner's token;
//   - if Lightspeed refuses our refresh token, another server may have just renewed it, so the row
//     is read again a few times before saying "connect Lightspeed again".

import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { lightspeedConnection } from "@/db/schema";
import { seal, unseal } from "@/lib/sealed";
import { NotConnectedError, RefusedError } from "../errors";

export const AUTH_URL = "https://cloud.lightspeedapp.com/auth/oauth/authorize";
export const TOKEN_URL = "https://cloud.lightspeedapp.com/auth/oauth/token";
export const API_URL = "https://api.lightspeedapp.com/API/V3/";

export type TokenResponse = { access_token: string; refresh_token?: string; expires_in?: number; scope?: string; token_type?: string };
export type TokenRequest = (body: Record<string, string>) => Promise<TokenResponse>;
type Conn = { accountId: string; refreshToken: string; accessToken: string | null; expiresAt: Date | null };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const usable = (c: Conn) => Boolean(c.accessToken && c.expiresAt && c.expiresAt.getTime() - Date.now() > 60_000);

// One POST to Lightspeed's token endpoint with the app's client id and secret. Without both, nothing
// is sent and the step says "not connected": Lightspeed would only refuse blank keys.
export const tokenRequest: TokenRequest = async (body) => {
  const id = process.env.LIGHTSPEED_CLIENT_ID, secret = process.env.LIGHTSPEED_CLIENT_SECRET;
  if (!id || !secret) throw new NotConnectedError("lightspeed", "The Lightspeed API client isn't set in Vercel (LIGHTSPEED_CLIENT_ID and LIGHTSPEED_CLIENT_SECRET), so MyGCOFLA can't sign in to Lightspeed. Nothing was sent.");
  const r = await fetch(TOKEN_URL, {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json", Accept: "application/json" },   // as MySSP sends it
    body: JSON.stringify({ client_id: id, client_secret: secret, ...body }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new RefusedError("lightspeed", `Lightspeed refused the sign-in (${r.status}).`, r.status);
  const data = (await r.json()) as TokenResponse;
  if (!data.access_token) throw new RefusedError("lightspeed", "Lightspeed's sign-in answer had no access token.");
  return data;
};

export class DbTokens {
  private refreshing: Promise<{ token: string; accountId: string }> | null = null;
  // Tokens Lightspeed issued that the database wouldn't take: written at the next call, because
  // losing a new refresh token means connecting Lightspeed again by hand.
  private pending: { from: string; data: TokenResponse; expires: Date } | null = null;

  constructor(private db: () => Promise<Db>, private request: TokenRequest = tokenRequest) {}

  async connection(): Promise<Conn> {
    const [row] = await (await this.db()).select().from(lightspeedConnection).limit(1);
    if (!row) throw new NotConnectedError("lightspeed", "Lightspeed isn't connected yet. An owner connects it on the Lightspeed screen.");
    try {
      return { accountId: row.accountId, refreshToken: unseal(row.refreshToken), accessToken: row.accessToken ? unseal(row.accessToken) : null, expiresAt: row.expiresAt };
    } catch (e) { throw new NotConnectedError("lightspeed", (e as Error).message); }
  }

  /** A valid access token and the account it is for. refused: a token Lightspeed just answered 401 to. */
  async access(refused: string | null = null): Promise<{ token: string; accountId: string }> {
    if (this.pending) await this.flushPending();
    const conn = await this.connection();
    if (usable(conn) && conn.accessToken !== refused) return { token: conn.accessToken!, accountId: conn.accountId };
    this.refreshing ??= this.renew(conn, refused).finally(() => { this.refreshing = null; });
    return this.refreshing;
  }

  private async renew(conn: Conn, refused: string | null): Promise<{ token: string; accountId: string }> {
    let data: TokenResponse;
    try { data = await this.request({ grant_type: "refresh_token", refresh_token: conn.refreshToken }); }
    catch (e) {
      if (e instanceof NotConnectedError) throw e;   // no API client keys: nothing was sent, and waiting won't help
      for (const ms of [0, 1000, 2500]) {
        if (ms) await sleep(ms);
        const fresh = await this.connection();
        if (fresh.accessToken && fresh.accessToken !== refused && (fresh.refreshToken !== conn.refreshToken || usable(fresh))) return { token: fresh.accessToken, accountId: fresh.accountId };
      }
      const status = e instanceof RefusedError ? e.status : undefined;
      if (status === 400 || status === 401) throw new RefusedError("lightspeed", "The Lightspeed sign-in has expired. Try again in a minute; if it still says this, an owner connects Lightspeed again.", status);
      throw new RefusedError("lightspeed", "Couldn't renew the Lightspeed sign-in just now. Try again in a moment.");
    }
    const expires = new Date(Date.now() + Number(data.expires_in ?? 3600) * 1000);
    let won: boolean;
    try { won = await this.save(conn.refreshToken, data, expires); }
    catch { this.pending = { from: conn.refreshToken, data, expires }; return { token: data.access_token, accountId: conn.accountId }; }
    if (won) return { token: data.access_token, accountId: conn.accountId };
    const theirs = await this.connection();   // another server renewed first: its token is the one kept
    return { token: theirs.accessToken && theirs.accessToken !== refused ? theirs.accessToken : data.access_token, accountId: conn.accountId };
  }

  // Writes renewed tokens only where the row still holds the refresh token they came from.
  private async save(from: string, data: TokenResponse, expires: Date): Promise<boolean> {
    const db = await this.db();
    let last: unknown;
    for (const ms of [0, 400, 1200]) {
      if (ms) await sleep(ms);
      try {
        const rows = await db.update(lightspeedConnection)
          .set({ accessToken: seal(data.access_token), refreshToken: seal(data.refresh_token || from), expiresAt: expires })
          .where(eq(lightspeedConnection.refreshToken, seal(from)))
          .returning({ id: lightspeedConnection.accountId });
        return rows.length > 0;
      } catch (e) { last = e; }
    }
    throw last;
  }

  private async flushPending() {
    const p = this.pending!;
    try { await this.save(p.from, p.data, p.expires); this.pending = null; } catch { /* tried again next call */ }
  }
}
