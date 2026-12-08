import { NextResponse } from "next/server";
import { appUrl } from "@/lib/appUrl";
import { SESSION_COOKIE } from "@/lib/session";

// Locks the app for the day; the device keeps its Microsoft sign-ins, so a PIN opens it again.
export async function POST() {
  const res = NextResponse.redirect(`${await appUrl()}/signin`, 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
