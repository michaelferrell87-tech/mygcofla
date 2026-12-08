// PINs: 4 to 6 digits, hashed with scrypt and a salt, compared in constant time.
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const PIN_MAX_FAILURES = 5;
export const pinOk = (pin: string) => /^\d{4,6}$/.test(pin);

export function hashPin(pin: string): string {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${scryptSync(pin, salt, 32).toString("base64")}`;
}

export function checkPin(pin: string, stored: string | null): boolean {
  if (!stored) return false;
  const [kind, salt, hash] = stored.split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64");
  const got = scryptSync(pin, Buffer.from(salt, "base64"), want.length);
  return timingSafeEqual(want, got);
}
