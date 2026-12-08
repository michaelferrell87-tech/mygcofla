// Secrets kept in the database locked with a key that lives only in Vercel (TOKEN_KEY, 32+ random
// characters), ported from MySSP's lib/sealed.js. Used for the Lightspeed tokens, so a copy of the
// database alone doesn't give them away. AES-256-GCM.
//
// The same text always seals to the same output (the nonce comes from the text and a second key), so
// "the row nobody renewed yet" can still be found by comparing the stored token.
//
// Once TOKEN_KEY is set, never change or remove it: the stored token can't be opened without it, and
// Lightspeed has to be connected again.

import { createCipheriv, createDecipheriv, createHmac, hkdfSync } from "node:crypto";

const PREFIX = "sealed1.";
type Env = Record<string, string | undefined>;

export const keyOn = (env: Env = process.env) => String(env.TOKEN_KEY ?? "").length >= 32;
export const isSealed = (v: string | null | undefined) => String(v ?? "").startsWith(PREFIX);

function keys(env: Env) {
  const master = Buffer.from(String(env.TOKEN_KEY), "utf8");
  const derive = (info: string) => Buffer.from(hkdfSync("sha256", master, Buffer.from("mygcofla-sealed-v1"), Buffer.from(info), 32));
  return { enc: derive("encrypt"), iv: derive("nonce") };
}

// Sealing needs TOKEN_KEY. Without it a token is never written in the clear: the caller is refused.
export function seal(plain: string, env: Env = process.env): string {
  if (isSealed(plain)) return plain;
  if (!keyOn(env)) throw new Error("TOKEN_KEY isn't set in Vercel (32 or more random characters), so the Lightspeed sign-in can't be stored safely.");
  const k = keys(env);
  const text = Buffer.from(plain, "utf8");
  const iv = createHmac("sha256", k.iv).update(text).digest().subarray(0, 12);
  const c = createCipheriv("aes-256-gcm", k.enc, iv);
  const out = Buffer.concat([c.update(text), c.final()]);
  return `${PREFIX}${Buffer.concat([iv, out, c.getAuthTag()]).toString("base64url")}`;
}

export function unseal(stored: string, env: Env = process.env): string {
  if (!isSealed(stored)) throw new Error("The stored Lightspeed sign-in isn't sealed. Connect Lightspeed again.");
  if (!keyOn(env)) throw new Error("The Lightspeed sign-in is locked with TOKEN_KEY, which isn't in Vercel now. Put the same TOKEN_KEY back and redeploy, or connect Lightspeed again.");
  const raw = Buffer.from(stored.slice(PREFIX.length), "base64url");
  try {
    const k = keys(env);
    const d = createDecipheriv("aes-256-gcm", k.enc, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(raw.length - 16));
    return Buffer.concat([d.update(raw.subarray(12, raw.length - 16)), d.final()]).toString("utf8");
  } catch {
    throw new Error("The Lightspeed sign-in couldn't be opened with the TOKEN_KEY in Vercel (it was changed). Put the earlier TOKEN_KEY back, or connect Lightspeed again.");
  }
}
