import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import { generateKeyPair, SignJWT, createLocalJWKSet, exportJWK } from "jose";
import { world } from "./helpers";
import { people } from "@/db/schema";
import { checkIdToken, challengeFor } from "@/lib/entra";
import { personForMicrosoft, setPin, unlockWithPin } from "@/lib/signin";
import { signDevice, readDevice, signSession, readSession, deviceWith, signFresh, readSession as rs } from "@/lib/session";
import { checkPin, hashPin } from "@/lib/pin";

const SECRET = "x".repeat(40);
const TENANT = "11111111-2222-3333-4444-555555555555", CLIENT = "client-abc";

async function tokenKit() {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
  const keys = createLocalJWKSet({ keys: [jwk] });
  const make = (claims: Record<string, unknown>, iss = `https://login.microsoftonline.com/${TENANT}/v2.0`) =>
    new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(iss).setAudience(CLIENT).setIssuedAt().setExpirationTime("5m").sign(privateKey);
  return { keys, make };
}

describe("Microsoft ID token", () => {
  it("takes a gcofla.com account in the company tenant and refuses anything else", async () => {
    const { keys, make } = await tokenKit();
    const c = { tenantId: TENANT, clientId: CLIENT };
    const good = await make({ tid: TENANT, nonce: "n1", preferred_username: "Pat@GCOFLA.com", name: "Pat", oid: "o1" });
    expect(await checkIdToken(c, good, "n1", keys)).toEqual({ email: "pat@gcofla.com", name: "Pat", oid: "o1" });
    await expect(checkIdToken(c, good, "other", keys)).rejects.toThrow(/didn't match/);
    await expect(checkIdToken(c, await make({ tid: TENANT, nonce: "n1", preferred_username: "pat@gmail.com" }), "n1", keys)).rejects.toThrow(/gcofla.com/);
    await expect(checkIdToken(c, await make({ tid: "other", nonce: "n1", preferred_username: "pat@gcofla.com" }), "n1", keys)).rejects.toThrow(/tenant/);
    await expect(checkIdToken(c, await make({ tid: TENANT, nonce: "n1" }, "https://evil.example/v2.0"), "n1", keys)).rejects.toThrow();
  });
  it("makes a PKCE challenge the way Microsoft checks it", () => {
    expect(challengeFor("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
});

describe("Cookies", () => {
  it("signs the device list and the day session, and rejects a forged or mixed-up one", async () => {
    const dev = await signDevice(["p1", "p2"], SECRET);
    expect(await readDevice(dev, SECRET)).toEqual(["p1", "p2"]);
    expect(await readDevice(dev, "y".repeat(40))).toEqual([]);
    expect(await readSession(dev, SECRET)).toBeNull();          // a device cookie isn't a session
    expect(await rs(await signFresh("p1", SECRET), SECRET)).toBeNull();
    expect(await readSession(await signSession("p1", SECRET), SECRET)).toBe("p1");
    expect(deviceWith(["a", "b"], "b")).toEqual(["b", "a"]);
  });
});

describe("Who may sign in", () => {
  it("lets in people on file, makes listed owners on first sign-in, and turns away others", async () => {
    const { db } = await world();
    await db.update(people).set({ email: "sales@gcofla.com" }).where(eq(people.id, "p_sales"));
    expect((await personForMicrosoft(db, { email: "sales@gcofla.com", name: "S", oid: "o-s" }, "")).ok).toBe(true);
    expect((await personForMicrosoft(db, { email: "sales@gcofla.com", name: "S", oid: "o-other" }, "")).ok).toBe(false);
    expect((await personForMicrosoft(db, { email: "new@gcofla.com", name: "N", oid: "o-n" }, "")).ok).toBe(false);
    const boss = await personForMicrosoft(db, { email: "boss@gcofla.com", name: "Boss", oid: "o-b" }, "boss@gcofla.com, x@gcofla.com");
    expect(boss.ok && boss.person.role).toBe("owner");
    await db.update(people).set({ active: false }).where(eq(people.id, "p_sales"));
    expect((await personForMicrosoft(db, { email: "sales@gcofla.com", name: "S", oid: "o-s" }, "")).ok).toBe(false);
  });
});

describe("PIN", () => {
  it("hashes and checks", () => {
    const h = hashPin("4821");
    expect(checkPin("4821", h)).toBe(true);
    expect(checkPin("4822", h)).toBe(false);
  });
  it("refuses weak PINs, opens only on a device the person signed in on, and locks after five misses", async () => {
    const { db } = await world();
    expect((await setPin(db, "p_sales", "1234", "1234")).ok).toBe(false);
    expect((await setPin(db, "p_sales", "4821", "4812")).ok).toBe(false);
    expect((await setPin(db, "p_sales", "4821", "4821")).ok).toBe(true);
    expect((await unlockWithPin(db, ["p_owner"], "p_sales", "4821")).ok).toBe(false);
    expect((await unlockWithPin(db, ["p_sales"], "p_sales", "4821")).ok).toBe(true);
    for (let i = 0; i < 4; i++) expect((await unlockWithPin(db, ["p_sales"], "p_sales", "0000")).ok).toBe(false);
    const fifth = await unlockWithPin(db, ["p_sales"], "p_sales", "0000");
    expect(!fifth.ok && fifth.locked).toBe(true);
    expect((await unlockWithPin(db, ["p_sales"], "p_sales", "4821")).ok).toBe(false);   // locked: Microsoft again
  });
});
