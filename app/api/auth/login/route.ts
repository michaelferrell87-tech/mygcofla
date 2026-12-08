import { NextResponse } from "next/server";
import { authorizeUrl, entraConfig, randomToken } from "@/lib/entra";
import { appUrl } from "@/lib/appUrl";
import { cookieFor } from "@/lib/session";

// Starts Microsoft sign-in. state, nonce and the PKCE verifier ride in a 10-minute cookie.
export async function GET() {
  const base = await appUrl();
  const c = entraConfig(base);
  if (!c) return NextResponse.redirect(`${base}/signin?e=${encodeURIComponent("Microsoft sign-in isn't set up yet.")}`);
  const state = randomToken(), nonce = randomToken(), verifier = randomToken();
  const res = NextResponse.redirect(authorizeUrl(c, state, verifier, nonce));
  res.cookies.set(cookieFor("mg_oidc", JSON.stringify({ state, nonce, verifier }), 600));
  return res;
}
