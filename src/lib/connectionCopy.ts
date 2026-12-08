// What the home page says about the outside systems, by role. An owner always gets the whole line, with
// a link to the Lightspeed screen; everyone else gets one sentence, and only when Lightspeed can't be
// used. Plain words only: setting names stay on the Lightspeed screen, and /api/health keeps its
// machine labels (src/lib/connections.ts).

import type { Role } from "./auth";
import type { Connections } from "./connections";

export const LIGHTSPEED_SCREEN = "/lightspeed";

// A piece of the line: plain words, or words that link to a screen.
export type Part = string | { text: string; href: string };

const toScreen = (text: string): Part => ({ text, href: LIGHTSPEED_SCREEN });
const NOT_YET = "Lightspeed isn't connected yet, so carts can't be marked sold. An owner connects it.";
const CANT_CHECK = ": can't check right now. Try again in a minute.";
const STAND_INS = ", the website and the DEQ workbook are stand-ins.";

// An owner's Lightspeed words. Every one links to the Lightspeed screen once: the words "Lightspeed
// screen" where they appear, the word "Lightspeed" otherwise.
function ownerLightspeed(c: Connections): Part[] {
  switch (c.lightspeed) {
    case "client not set":
    case "token key not set": return ["Lightspeed: setup isn't finished. Ask Claude to finish it, then connect on the ", toScreen("Lightspeed screen"), "."];
    case "not connected": return ["Lightspeed: ready to connect on the ", toScreen("Lightspeed screen"), "."];
    case "connected": return [toScreen("Lightspeed"), `: connected${c.lightspeedAccount ? ` (${c.lightspeedAccount})` : ""}.`];
    case "unknown": return [toScreen("Lightspeed"), CANT_CHECK];
    case "demo": return ["Demo: ", toScreen("Lightspeed"), STAND_INS];
  }
}

// A label other than "not connected" (a laptop's "demo", say) is shown as it is.
const website = (label: string) => label === "not connected" ? "Website: not connected yet; carts are listed and taken down on the GCR site by hand." : `Website: ${label}.`;
const workbook = (label: string) => label === "not connected" ? "DEQ workbook: not connected yet; DEQ rows are kept in MyGCOFLA." : `DEQ workbook: ${label}.`;

// null: nothing to show this person.
export function connectionLine(c: Connections, role: Role): Part[] | null {
  if (role === "owner") {
    const lightspeed = ownerLightspeed(c);
    return c.lightspeed === "demo" ? lightspeed : [...lightspeed, ` · ${website(c.website)} · ${workbook(c.deqWorkbook)}`];
  }
  switch (c.lightspeed) {
    case "connected": return null;
    case "unknown": return [`Lightspeed${CANT_CHECK}`];
    case "demo": return [`Demo: Lightspeed${STAND_INS}`];
    default: return [NOT_YET];   // client not set, token key not set, not connected
  }
}

// The line as plain words, without its links.
export const lineText = (parts: Part[] | null): string => (parts ?? []).map((p) => (typeof p === "string" ? p : p.text)).join("");
