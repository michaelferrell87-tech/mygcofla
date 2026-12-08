"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { setPin, unlockWithPin } from "@/lib/signin";
import { DEVICE_COOKIE, FRESH_COOKIE, readDevice, readFresh, sessionCookie, signSession } from "@/lib/session";

export async function pinSignIn(form: FormData) {
  const jar = await cookies();
  const r = await unlockWithPin(await getDb(), await readDevice(jar.get(DEVICE_COOKIE)?.value), String(form.get("person")), String(form.get("pin") ?? ""));
  if (!r.ok) redirect(`/signin?e=${encodeURIComponent(r.message)}`);
  jar.set(sessionCookie(await signSession(r.person.id)));
  redirect("/");
}

// Only within 10 minutes of a Microsoft sign-in, for the person who just signed in.
export async function choosePin(form: FormData) {
  const jar = await cookies();
  const id = await readFresh(jar.get(FRESH_COOKIE)?.value);
  if (!id) redirect(`/signin?e=${encodeURIComponent("Sign in with Microsoft again to set your PIN.")}`);
  const r = await setPin(await getDb(), id, String(form.get("pin") ?? ""), String(form.get("confirm") ?? ""));
  if (!r.ok) redirect(`/pin?e=${encodeURIComponent(r.message)}`);
  jar.delete(FRESH_COOKIE);
  redirect("/");
}
