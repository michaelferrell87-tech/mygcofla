// Phase 0 serial reconciliation (HANDOFF "Phase 0 before go-live"). Phase 1 trusts the serial, so before
// the first real close we count how many cart serials agree across Lightspeed, the Sold with DEQ workbook
// and Motorcode, store by store, and list every one that doesn't for a person to settle.
//
// Read only: this compares exports. It never decides which source is right and never changes one.
// A near match (one character off, or the same last six digits) is flagged as a likely typo, never merged.

export type Source = "lightspeed" | "deq" | "motorcode";
export const SOURCES: Source[] = ["lightspeed", "deq", "motorcode"];

export type SerialRow = {
  source: Source;
  serial: string;            // as written in the source
  store: string | null;      // already mapped to a MyGCOFLA store name, or null when unknown
  ref: string;               // where to find it again: sheet row, sale id, profile id
  sold: boolean | null;      // the source says this cart is sold (null: the source doesn't say)
  fleet?: boolean;           // rental or lease fleet: not expected to have a DEQ row
  motorcodeDone?: boolean | null; // DEQ's MOTORCODE tick, when the source is DEQ
};

/** Same serial for matching: upper case, no spaces, dashes, dots or slashes. Letters stay letters. */
export function normalizeSerial(s: string): string {
  return s.toUpperCase().replace(/[\s\-./_]/g, "").trim();
}

/** Looks like a cart serial or VIN at all (blank cells, "TBD", "pending", "n/a" are not). */
export function looksLikeSerial(s: string): boolean {
  const n = normalizeSerial(s);
  return n.length >= 6 && /\d{4,}/.test(n) && !/^(TBD|PENDING|NA|NONE|UNKNOWN)/.test(n);
}

function oneEditApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    let diff = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && ++diff > 1) return false;
    if (diff === 1) return true;
    return false;
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  let i = 0, j = 0, skipped = false;
  while (i < s.length && j < l.length) {
    if (s[i] === l[j]) { i++; j++; continue; }
    if (skipped) return false;
    skipped = true; j++;
  }
  return true;
}

function swappedNeighbours(a: string, b: string): boolean {
  if (a.length !== b.length || a === b) return false;
  const d: number[] = [];
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d.push(i);
  return d.length === 2 && d[1] === d[0]! + 1 && a[d[0]!] === b[d[1]!] && a[d[1]!] === b[d[0]!];
}

const lastDigits = (n: string, k = 6) => { const m = n.match(/(\d+)$/); return m && m[1]!.length >= k ? m[1]!.slice(-k) : null; };

export type NearMatch = { a: string; b: string; why: "one character off" | "two characters swapped" | "same last 6 digits" };

export type SerialEntry = {
  key: string;                         // normalized serial
  rows: SerialRow[];
  in: Record<Source, boolean>;
  stores: string[];                    // distinct stores named across sources
  issues: string[];                    // plain-language reasons a person should look
};

export type Recon = {
  entries: SerialEntry[];
  near: NearMatch[];
  skipped: SerialRow[];                // rows whose serial cell isn't a serial
  counts: Record<string, Record<string, number>>; // store -> bucket -> count
};

const label: Record<Source, string> = { lightspeed: "Lightspeed", deq: "DEQ", motorcode: "Motorcode" };

/**
 * Expectations (phase 1 rules, HANDOFF and 05 Decisions):
 *  - every cart sold (DEQ row, or sold in Lightspeed) is in all three sources;
 *  - every cart in Lightspeed has a Motorcode profile (store-owned until sold);
 *  - a DEQ row is not expected for an unsold or fleet cart.
 */
export function reconcile(rows: SerialRow[]): Recon {
  const skipped: SerialRow[] = [];
  const byKey = new Map<string, SerialRow[]>();
  for (const r of rows) {
    if (!looksLikeSerial(r.serial)) { skipped.push(r); continue; }
    const k = normalizeSerial(r.serial);
    byKey.set(k, [...(byKey.get(k) ?? []), r]);
  }

  const entries: SerialEntry[] = [];
  for (const [key, rs] of byKey) {
    const has = (s: Source) => rs.some((r) => r.source === s);
    const inn = { lightspeed: has("lightspeed"), deq: has("deq"), motorcode: has("motorcode") };
    const stores = [...new Set(rs.map((r) => r.store).filter((s): s is string => !!s))].sort();
    const sold = rs.some((r) => r.sold === true);
    const fleet = rs.some((r) => r.fleet);
    const issues: string[] = [];

    if (sold && !fleet) for (const s of SOURCES) if (!inn[s]) issues.push(`sold but not in ${label[s]}`);
    if (!sold && inn.lightspeed && !inn.motorcode) issues.push("in Lightspeed but no Motorcode profile");
    if (!inn.lightspeed) issues.push("not in Lightspeed");
    if (stores.length > 1) issues.push(`store differs: ${stores.join(" / ")}`);
    for (const s of SOURCES) {
      const n = rs.filter((r) => r.source === s).length;
      if (n > 1) issues.push(`${n} rows in ${label[s]}`);
    }
    const deq = rs.filter((r) => r.source === "deq");
    if (deq.length && inn.motorcode === false && deq.some((r) => r.motorcodeDone === true)) issues.push("DEQ ticks Motorcode but no Motorcode profile found");
    const mcSold = rs.some((r) => r.source === "motorcode" && r.sold === true);
    if (deq.length && inn.motorcode && !mcSold) issues.push("DEQ row but Motorcode still shows the store as owner");

    entries.push({ key, rows: rs, in: inn, stores, issues: [...new Set(issues)] });
  }
  entries.sort((a, b) => a.key.localeCompare(b.key));

  // Near matches only between serials that are NOT already in all three sources; otherwise every pair
  // of neighbours off one factory run (ZU2122-177287 / ZU2122-177288) would flood the list.
  const loose = entries.filter((e) => !(e.in.lightspeed && e.in.deq && e.in.motorcode));
  const near: NearMatch[] = [];
  const seen = new Set<string>();
  const add = (a: string, b: string, why: NearMatch["why"]) => {
    const id = [a, b].sort().join("|");
    if (seen.has(id)) return;
    seen.add(id); near.push({ a, b, why });
  };
  // Only compare serials that never appear together in one source: a typo shows as A in one source and B in another.
  const srcs = new Map(entries.map((e) => [e.key, new Set(e.rows.map((r) => r.source))]));
  const disjoint = (a: string, b: string) => [...srcs.get(a)!].every((s) => !srcs.get(b)!.has(s));
  const byTail = new Map<string, string[]>();
  for (const e of entries) { const t = lastDigits(e.key); if (t) byTail.set(t, [...(byTail.get(t) ?? []), e.key]); }
  for (const e of loose) {
    const t = lastDigits(e.key);
    for (const o of (t && byTail.get(t)) || []) if (o !== e.key && disjoint(e.key, o)) add(e.key, o, "same last 6 digits");
    for (const o of entries) {
      if (o.key === e.key || !disjoint(e.key, o.key)) continue;
      if (swappedNeighbours(e.key, o.key)) add(e.key, o.key, "two characters swapped");
      else if (oneEditApart(e.key, o.key)) add(e.key, o.key, "one character off");
    }
  }
  const nearKeys = new Set(near.flatMap((n) => [n.a, n.b]));
  for (const e of entries) if (nearKeys.has(e.key)) e.issues.push("possible typo of another serial (see Near matches)");

  const counts: Recon["counts"] = {};
  const bump = (store: string, b: string) => { (counts[store] ??= {})[b] = (counts[store]![b] ?? 0) + 1; };
  for (const e of entries) {
    const store = e.stores.length === 1 ? e.stores[0]! : e.stores.length ? "Multiple stores" : "Unknown store";
    bump(store, "serials");
    bump(store, e.in.lightspeed && e.in.deq && e.in.motorcode ? "in all three" : "not in all three");
    bump(store, e.issues.length ? "needs a look" : "clean");
    for (const s of SOURCES) if (e.in[s]) bump(store, `in ${label[s]}`);
  }
  return { entries, near, skipped, counts };
}
