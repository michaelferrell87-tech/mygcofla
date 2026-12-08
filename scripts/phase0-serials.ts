// Phase 0 serial check: compares cart serials across the Lightspeed, Sold with DEQ and Motorcode exports.
// Read only. Writes CSVs and a summary to --out; changes nothing anywhere.
//
//   npx tsx scripts/phase0-serials.ts --deq deq.tsv [--ls lightspeed.csv] [--mc motorcode.csv] --out ./phase0
//
// Exports hold customer names: keep them and the output out of git.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { reconcile, SOURCES, type SerialRow } from "../src/lib/serialRecon";
import { readDeq, readLightspeed, readMotorcode } from "../src/lib/serialReconInput";

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i]!.replace(/^--/, ""), process.argv[i + 1] ?? "");
const out = args.get("out") ?? "./phase0-out";
mkdirSync(out, { recursive: true });

const rows: SerialRow[] = [];
const loaded: string[] = [];
const load = (k: string, f: (t: string) => SerialRow[], name: string) => {
  const p = args.get(k);
  if (!p) return;
  for (const file of p.split(",")) { const rs = f(readFileSync(file, "utf8")); rows.push(...rs); loaded.push(`${name}: ${rs.length} rows from ${file}`); }
};
load("deq", (t) => readDeq(t), "DEQ");
load("ls", readLightspeed, "Lightspeed");
load("mc", readMotorcode, "Motorcode");
if (!rows.length) { console.error("No rows. Pass --deq, --ls and/or --mc."); process.exit(1); }

const r = reconcile(rows);
const present = new Set(rows.map((x) => x.source));
// With a source missing, every "not in <source>" issue is noise: drop those and say so in the summary.
const missingLabel = SOURCES.filter((s) => !present.has(s)).map((s) => ({ lightspeed: "Lightspeed", deq: "DEQ", motorcode: "Motorcode" })[s]);
const relevant = (i: string) => !missingLabel.some((m) => i.endsWith(`in ${m}`) || i.endsWith(m) || (m === "Motorcode" && /Motorcode (profile|still)/.test(i)));

const csv = (cells: (string | number | boolean | null | undefined)[]) =>
  cells.map((c) => { const s = c === null || c === undefined ? "" : String(c); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",");

const head = ["serial", "stores", "in_lightspeed", "in_deq", "in_motorcode", "issues", "lightspeed_refs", "deq_refs", "motorcode_refs"];
const lines = (only: boolean) => [csv(head), ...r.entries
  .map((e) => ({ e, issues: e.issues.filter(relevant) }))
  .filter(({ issues }) => !only || issues.length)
  .map(({ e, issues }) => csv([e.rows[0]!.serial, e.stores.join(" / "), e.in.lightspeed, e.in.deq, e.in.motorcode, issues.join("; "),
    ...SOURCES.map((s) => e.rows.filter((x) => x.source === s).map((x) => x.ref).join(" | "))]))];

writeFileSync(join(out, "all-serials.csv"), lines(false).join("\n") + "\n");
writeFileSync(join(out, "needs-a-look.csv"), lines(true).join("\n") + "\n");
writeFileSync(join(out, "near-matches.csv"), [csv(["serial_a", "serial_b", "why"]), ...r.near.map((n) => csv([n.a, n.b, n.why]))].join("\n") + "\n");
writeFileSync(join(out, "not-a-serial.csv"), [csv(["source", "cell", "ref"]), ...r.skipped.map((s) => csv([s.source, s.serial, s.ref]))].join("\n") + "\n");

const issueCount = new Map<string, number>();
for (const e of r.entries) for (const i of e.issues.filter(relevant)) { const k = i.replace(/^store differs: .*/, "store differs").replace(/^\d+ rows in/, "duplicate rows in"); issueCount.set(k, (issueCount.get(k) ?? 0) + 1); }
const look: Record<string, number> = {};
for (const e of r.entries) if (e.issues.some(relevant)) { const s = e.stores.length === 1 ? e.stores[0]! : e.stores.length ? "Multiple stores" : "Unknown store"; look[s] = (look[s] ?? 0) + 1; }
const stores = Object.keys(r.counts).sort();
const md = [
  "# Phase 0 serial check", "",
  ...loaded.map((l) => `- ${l}`),
  missingLabel.length ? `- Not loaded yet: ${missingLabel.join(", ")} (issues about them are left out)` : "- All three sources loaded",
  "", "| Store | Serials | Need a look | " + SOURCES.map((s) => `In ${s}`).join(" | ") + " |", "|---|---|---|---|---|---|",
  ...stores.map((s) => { const c = r.counts[s]!; return `| ${s} | ${c["serials"] ?? 0} | ${look[s] ?? 0} | ${c["in Lightspeed"] ?? 0} | ${c["in DEQ"] ?? 0} | ${c["in Motorcode"] ?? 0} |`; }),
  "", "## Issues", "", ...[...issueCount].sort((a, b) => b[1] - a[1]).map(([k, n]) => `- ${n} × ${k}`),
  "", `Near matches (likely typos): ${r.near.length}. Cells that aren't serials: ${r.skipped.length}.`,
].join("\n");
writeFileSync(join(out, "summary.md"), md + "\n");
console.log(md);
