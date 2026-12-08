import { describe, expect, it } from "vitest";
import { ownerTokenMatches } from "@/lib/owner";
import nextConfig from "../next.config";
import vercel from "../vercel.json";

describe("owner link token", () => {
  it("matches only the exact token", () => {
    expect(ownerTokenMatches("abcDEF1234567890", "abcDEF1234567890")).toBe(true);
    expect(ownerTokenMatches("abcDEF123456789", "abcDEF1234567890")).toBe(false);
    expect(ownerTokenMatches("abcdef1234567890", "abcDEF1234567890")).toBe(false);
    expect(ownerTokenMatches(undefined, "abcDEF1234567890")).toBe(false);
    expect(ownerTokenMatches("", "")).toBe(false);
  });
});

describe("security headers", () => {
  it("sends the headers on every path", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((r) => r.source === "/:path*");
    const keys = all?.headers.map((h) => h.key) ?? [];
    for (const k of ["Strict-Transport-Security", "X-Content-Type-Options", "X-Frame-Options", "Content-Security-Policy", "Referrer-Policy"]) expect(keys).toContain(k);
    // The owner's private link (?t=...) must never ride out in a Referer header.
    expect(all?.headers.find((h) => h.key === "Referrer-Policy")?.value).toBe("same-origin");
  });
});

describe("sync schedule", () => {
  it("runs during store hours only, in UTC, both CST and CDT", () => {
    const hours = vercel.crons[0]!.schedule.split(" ")[1]!;
    expect(hours).toBe("0-1,12-23");
  });
});
