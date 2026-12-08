import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDb } from "@/db/client";
import { checkIdToken, entraConfig, redeemCode } from "@/lib/entra";
import { appUrl } from "@/lib/appUrl";
import { personForMicrosoft } from "@/lib/signin";
import { DEVICE_COOKIE, deviceCookie, deviceWith, freshCookie, readDevice, sessionCookie, signDevice, signFresh, signSession } from "@/lib/session";

// Microsoft sends the person back here. Check everything, then: remember them on this device, sign
// them in for the day, and send them to set a PIN if they have none.
export async function GET(req: Request) {
  const base = await appUrl();
  const fail = (m: string) => NextResponse.redirect(`${base}/signin?e=${encodeURIComponent(m)}`);
  const c = entraConfig(base);
  if (!c) return fail("Microsoft sign-in isn't set up yet.");
  const url = new URL(req.url);
  const jar = await cookies();
  let saved: { state?: string; nonce?: string; verifier?: string } = {};
  try { saved = JSON.parse(jar.get("mg_oidc")?.value ?? "{}"); } catch { /* treated as missing */ }
  if (url.searchParams.get("error")) return fail(url.searchParams.get("error_description")?.split("\n")[0] ?? "Microsoft didn't sign you in.");
  const code = url.searchParams.get("code");
  if (!code || !saved.state || url.searchParams.get("state") !== saved.state || !saved.nonce || !saved.verifier) return fail("That sign-in expired. Try again.");
  let who;
  try { who = await checkIdToken(c, await redeemCode(c, code, saved.verifier), saved.nonce); }
  catch (e) { return fail(e instanceof Error ? e.message : "Microsoft sign-in failed."); }
  const r = await personForMicrosoft(await getDb(), who);
  if (!r.ok) return fail(r.message);
  const ids = deviceWith(await readDevice(jar.get(DEVICE_COOKIE)?.value), r.person.id);
  const res = NextResponse.redirect(r.person.pinHash ? `${base}/` : `${base}/pin`);
  res.cookies.set(deviceCookie(await signDevice(ids)));
  res.cookies.set(sessionCookie(await signSession(r.person.id)));
  if (!r.person.pinHash) res.cookies.set(freshCookie(await signFresh(r.person.id)));
  res.cookies.delete("mg_oidc");
  return res;
}
