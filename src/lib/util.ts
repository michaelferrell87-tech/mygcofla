import { randomBytes, randomUUID } from "node:crypto";

export const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 20)}`;

// QR codes and owner links: short, no look-alike letters, hard to guess.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export function shortCode(length = 10): string {
  const bytes = randomBytes(length);
  let out = "";
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}

export const dollars = (cents: number | null | undefined) =>
  cents == null ? "" : (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

export const toCents = (v: string | number): number => {
  const n = typeof v === "number" ? v : Number(String(v).replace(/[$,\s]/g, ""));
  if (!Number.isFinite(n)) throw new Error(`Not an amount: ${v}`);
  return Math.round(n * 100);
};

// Calendar dates are read in Central time, where all four stores are.
export function todayCentral(at: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(at);
}

const DAY = 864e5;
export function daysBetween(fromYmd: string, toYmd: string): number {
  return Math.round((Date.parse(`${toYmd}T12:00:00Z`) - Date.parse(`${fromYmd}T12:00:00Z`)) / DAY);
}

export function addDays(ymd: string, days: number): string {
  return new Date(Date.parse(`${ymd}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

// The Wednesday a commission is paid on: the next Wednesday on or after the day it became ready.
export function payWednesday(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`).getUTCDay();   // 0 Sun .. 3 Wed
  return addDays(ymd, (3 - d + 7) % 7);
}

// Serials are compared stripped of spaces and dashes, upper case. The stored serial keeps its stamp.
export const serialKey = (s: string) => s.replace(/[\s-]/g, "").toUpperCase();
