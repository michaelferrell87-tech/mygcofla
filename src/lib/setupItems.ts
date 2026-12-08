// Setup an owner still has to finish, for the home page's "What needs someone": worked out each time
// from the connections and the store rows, never stored. Owners only, and never in demo or when the
// connection can't be checked (the Connections line says so instead).

import type { Role } from "./auth";
import type { Connections } from "./connections";
import type { ExceptionItem } from "./exceptions";
import { LIGHTSPEED_SCREEN } from "./connectionCopy";

export type StoreLink = { name: string; lightspeedShopId: string | null };

const LIGHTSPEED = "setup_lightspeed", STORE_SHOP = "setup_store_shop";

// The "Who" column: setup waits on an owner, not on a duty holder. null for every other kind.
export const setupWho = (kind: string): string | null => (kind === LIGHTSPEED || kind === STORE_SHOP ? "Owner" : null);

export function setupItems(conn: Pick<Connections, "lightspeed">, stores: StoreLink[], role: Role): ExceptionItem[] {
  if (role !== "owner") return [];
  const connect = { kind: LIGHTSPEED, detail: "Connect it on the Lightspeed screen", href: LIGHTSPEED_SCREEN, tone: "red" } as const;
  switch (conn.lightspeed) {
    case "client not set":
    case "token key not set": return [{ ...connect, title: "Setup isn't finished" }];
    case "not connected": return [{ ...connect, title: "Lightspeed isn't connected" }];
    case "connected": {
      const unlinked = stores.filter((s) => !s.lightspeedShopId).map((s) => s.name).sort((a, b) => a.localeCompare(b));
      return unlinked.length ? [{ kind: STORE_SHOP, title: "Store not linked to its Lightspeed shop", detail: unlinked.join(", "), href: LIGHTSPEED_SCREEN, tone: "amber" }] : [];
    }
    default: return [];   // demo and unknown
  }
}
