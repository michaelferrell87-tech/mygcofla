// The four steps at the top of the Lightspeed screen, worked out from the records each time (never
// stored): connect, read the lists, link the four stores, add staff. Green is done, amber is the one
// to do now, muted is not yet. Adding staff never blocks anything, so it is never the amber one.

import type { Screen, StoreLink } from "@/lib/lightspeedSync";

export type Tone = "done" | "now" | "later";
export type Step = { label: string; detail: string; tone: Tone };

export type ChecklistInput = {
  screen: Screen;
  account: { name: string; connectedAt: Date } | null;
  readAt: Date | null;                            // the newest ls_employee synced_at: the last read
  stores: Pick<StoreLink, "name" | "shopId">[];   // the four
  notAdded: number | null;                        // active employees not yet staff; null until read
};

const TONE: Record<Tone, string> = { done: "tone-green", now: "tone-amber", later: "muted" };
const CT = "America/Chicago";

// Central time, where all four stores are: "Dec 8, 2026, 3:04 PM".
export const when = (d: Date) =>
  `${d.toLocaleDateString("en-US", { timeZone: CT, month: "short", day: "numeric", year: "numeric" })}, ${d.toLocaleTimeString("en-US", { timeZone: CT, hour: "numeric", minute: "2-digit" })}`;

const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

// Step 1 when it isn't done: what is in the way.
const NOT_CONNECTED: Partial<Record<Screen, string>> = {
  demo: "Demo: a stand-in Lightspeed, nothing to connect",
  "client not set": "Waiting for the setup in Vercel",
  "token key not set": "Waiting for the setup in Vercel",
  expired: "The sign-in has expired; press Connect again",
  unopenable: "The saved sign-in can't be opened; press Connect again",
};

export function checklist(c: ChecklistInput): Step[] {
  const working = c.screen === "connected" || c.screen === "shops refused" || c.screen === "no answer";
  const missing = c.stores.filter((s) => !s.shopId).map((s) => s.name);
  const linked = c.stores.length - missing.length;
  const blocking = [
    working && c.account
      ? { label: "Connect Lightspeed", done: true, detail: `Connected to ${c.account.name} on ${when(c.account.connectedAt)}` }
      : { label: "Connect Lightspeed", done: false, detail: NOT_CONNECTED[c.screen] ?? "Not connected yet" },
    { label: "Read shops and employees", done: Boolean(c.readAt), detail: c.readAt ? `Read ${when(c.readAt)}` : "Not read yet" },
    {
      label: "Link the four stores", done: missing.length === 0,
      detail: !missing.length ? "All four linked" : !linked ? "None of the four linked yet"
        : `${linked} of ${c.stores.length} linked; ${list(missing)} still ${missing.length === 1 ? "needs its shop" : "need their shops"}`,
    },
  ];
  const now = blocking.findIndex((s) => !s.done);
  const n = c.notAdded;
  return [
    ...blocking.map((s, i): Step => ({ label: s.label, detail: s.detail, tone: s.done ? "done" : i === now ? "now" : "later" })),
    {
      label: "Add staff", tone: n === 0 ? "done" : "later",
      detail: n === null ? "After the lists are read" : n === 0 ? "Everyone in the list is added" : `${n} employee${n === 1 ? "" : "s"} not added yet`,
    },
  ];
}

export function Checklist({ steps }: { steps: Step[] }) {
  return (
    <ol className="steps">
      {steps.map((s, i) => (
        <li key={s.label} className={TONE[s.tone]}>
          <span className="mark">{s.tone === "done" ? "✓" : i + 1}</span>
          <span><b>{s.label}:</b> {s.detail}</span>
        </li>
      ))}
    </ol>
  );
}
