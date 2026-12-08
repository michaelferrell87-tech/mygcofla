// Sign-in decisions kept apart from cookies and HTTP, so they can be tested.

import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { auditEvents, people } from "@/db/schema";
import type { SignedInUser } from "./entra";
import { checkPin, hashPin, pinOk, PIN_MAX_FAILURES } from "./pin";
import { newId } from "./util";

// After Microsoft: the gcofla.com account must belong to an active person in MyGCOFLA. The emails in
// OWNER_EMAILS (set on Vercel, never in the repo) are made owners on their first sign-in, so the first
// owner can add everyone else.
export async function personForMicrosoft(db: Db, u: SignedInUser, ownerEmails = process.env.OWNER_EMAILS ?? "") {
  const [p] = await db.select().from(people).where(sql`lower(${people.email}) = ${u.email}`);
  if (p) {
    if (!p.active) return { ok: false as const, message: "Your MyGCOFLA access is turned off. Ask an owner." };
    if (p.entraOid && u.oid && p.entraOid !== u.oid) return { ok: false as const, message: "This email is tied to a different Microsoft account. Ask an owner." };
    if (!p.entraOid && u.oid) await db.update(people).set({ entraOid: u.oid }).where(eq(people.id, p.id));
    return { ok: true as const, person: p };
  }
  const owners = ownerEmails.toLowerCase().split(/[,\s]+/).filter(Boolean);
  if (!owners.includes(u.email)) return { ok: false as const, message: `${u.email} isn't set up in MyGCOFLA yet. Ask an owner to add you.` };
  const [made] = await db.insert(people).values({ id: newId("p"), name: u.name, email: u.email, role: "owner", canSeeCommission: true, entraOid: u.oid || null }).returning();
  await db.insert(auditEvents).values({ actor: made!.id, subject: `person:${made!.id}`, action: "first_owner", after: { email: u.email } });
  return { ok: true as const, person: made! };
}

export async function setPin(db: Db, personId: string, pin: string, confirm: string) {
  if (!pinOk(pin)) return { ok: false as const, message: "Use 4 to 6 digits." };
  if (pin !== confirm) return { ok: false as const, message: "The two PINs don't match." };
  if (/^(\d)\1+$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) return { ok: false as const, message: "Pick a PIN that isn't a run or one digit repeated." };
  await db.update(people).set({ pinHash: hashPin(pin), pinFailures: 0 }).where(eq(people.id, personId));
  await db.insert(auditEvents).values({ actor: personId, subject: `person:${personId}`, action: "pin_set" });
  return { ok: true as const };
}

// Everyday sign-in. Only people already signed in with Microsoft on this device can use a PIN here.
// Five wrong PINs in a row lock the PIN; the person signs in with Microsoft again and sets a new one.
export async function unlockWithPin(db: Db, deviceIds: string[], personId: string, pin: string) {
  if (!deviceIds.includes(personId)) return { ok: false as const, message: "Sign in with Microsoft on this device first." };
  const [p] = await db.select().from(people).where(and(eq(people.id, personId), eq(people.active, true)));
  if (!p) return { ok: false as const, message: "That person can't sign in." };
  if (!p.pinHash) return { ok: false as const, message: "No PIN set yet. Sign in with Microsoft to set one." };
  if (p.pinFailures >= PIN_MAX_FAILURES) return { ok: false as const, locked: true, message: "Too many wrong PINs. Sign in with Microsoft again to set a new one." };
  if (!checkPin(pin, p.pinHash)) {
    const failures = p.pinFailures + 1;
    await db.update(people).set({ pinFailures: failures, ...(failures >= PIN_MAX_FAILURES ? { pinHash: null } : {}) }).where(eq(people.id, p.id));
    return failures >= PIN_MAX_FAILURES
      ? { ok: false as const, locked: true, message: "Too many wrong PINs. Sign in with Microsoft again to set a new one." }
      : { ok: false as const, message: `Wrong PIN. ${PIN_MAX_FAILURES - failures} tries left.` };
  }
  if (p.pinFailures) await db.update(people).set({ pinFailures: 0 }).where(eq(people.id, p.id));
  return { ok: true as const, person: p };
}
