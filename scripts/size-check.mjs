// Fails when a source file grows past 400 lines, so no file turns into a junk drawer (SSP's rule).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
const LIMIT = 400, roots = ["src", "app"], big = [];
const walk = (d) => readdirSync(d).forEach((f) => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(p) && (readFileSync(p, "utf8").split("\n").length > LIMIT) && big.push(p); });
roots.forEach(walk);
if (big.length) { console.error(`Over ${LIMIT} lines: ${big.join(", ")}`); process.exit(1); }
console.log("File sizes ok.");
