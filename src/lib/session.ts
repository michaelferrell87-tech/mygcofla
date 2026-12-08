// Two signed cookies, so staff sign in with Microsoft once and use a PIN after that:
//   mg_device  (180 days) the people who have signed in with Microsoft on this device
//   mg_session (12 hours) who is using it now, opened with that person's PIN
// Both hold ids only; every request reads the person again, so turning someone off in MyGCOFLA
// (person.active = false) shuts them out at once. mg_fresh (10 minutes) lets a person set their PIN
// right after Microsoft sign-in, and only then.

import { SignJWT, jwtVerify } from "jose";

export const DEVICE_COOKIE = "mg_device";
export const SESSION_COOKIE = "mg_session";
export const FRESH_COOKIE = "mg_fresh";
const LIFE = { device: 180 * 86400, session: 12 * 3600, fresh: 600 } as const;
type Kind = keyof typeof LIFE;

function key(secret = process.env.SESSION_SECRET) {
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be set (32 characters or more).");
  return new TextEncoder().encode(secret);
}

async function sign(kind: Kind, ids: string[], secret?: string) {
  return new SignJWT({ kind, ids }).setProtectedHeader({ alg: "HS256" }).setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + LIFE[kind]).setIssuer("mygcofla").sign(key(secret));
}

async function read(kind: Kind, token: string | undefined, secret?: string): Promise<string[]> {
  if (!token) return [];
  try {
    const { payload } = await jwtVerify(token, key(secret), { issuer: "mygcofla", algorithms: ["HS256"] });
    return payload.kind === kind && Array.isArray(payload.ids) ? payload.ids.filter((x): x is string => typeof x === "string") : [];
  } catch { return []; }
}

// A shared shop tablet can hold a few people; the newest sign-in goes first.
export const deviceWith = (ids: string[], personId: string) => [personId, ...ids.filter((x) => x !== personId)].slice(0, 12);

export const signDevice = (ids: string[], s?: string) => sign("device", ids, s);
export const readDevice = (t: string | undefined, s?: string) => read("device", t, s);
export const signSession = (id: string, s?: string) => sign("session", [id], s);
export const readSession = async (t: string | undefined, s?: string) => (await read("session", t, s))[0] ?? null;
export const signFresh = (id: string, s?: string) => sign("fresh", [id], s);
export const readFresh = async (t: string | undefined, s?: string) => (await read("fresh", t, s))[0] ?? null;

export const cookieFor = (name: string, value: string, maxAge: number) => ({
  name, value, httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge,
});
export const deviceCookie = (v: string) => cookieFor(DEVICE_COOKIE, v, LIFE.device);
export const sessionCookie = (v: string) => cookieFor(SESSION_COOKIE, v, LIFE.session);
export const freshCookie = (v: string) => cookieFor(FRESH_COOKIE, v, LIFE.fresh);
