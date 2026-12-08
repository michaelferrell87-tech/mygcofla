// Zapier posts into MyGCOFLA with a shared secret in the X-Hook-Secret header. Only the secret's
// SHA-256 is stored (ZAPIER_HOOK_SECRET_SHA256), and it is compared in constant time.
import { createHash, timingSafeEqual } from "node:crypto";

export function sha256Hex(s: string) {
  return createHash("sha256").update(s, "utf8").digest("hex");
}

export function hookSecretOk(given: string | null, storedSha256 = process.env.ZAPIER_HOOK_SECRET_SHA256 ?? ""): boolean {
  if (!given || !/^[0-9a-f]{64}$/i.test(storedSha256)) return false;
  const a = Buffer.from(sha256Hex(given), "hex");
  const b = Buffer.from(storedSha256.toLowerCase(), "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
