// GCR (the current website vendor). GCR offers a vehicle listings API for a flat $50 a month for all
// locations, and Caleb at GCR promised the docs. Until they arrive, nothing here calls GCR: every
// method says "not connected", the close shows the delist as waiting, and staff delist by hand.
//
// OPEN SEAM: once the docs are in, fill in the four calls below and set `supports` from what the
// API really allows (can it create listings with photos, or only read?). Keys live in Vercel env:
// GCR_API_BASE and GCR_API_KEY, never in the database or git.

import type { ListingPayload, WebsiteAdapter } from "./types";
import { NotConnectedError } from "../errors";

const WAITING = "GCR's listing API isn't connected yet (waiting on the API docs from Caleb and the $50/mo access). Do this one on the GCR site by hand.";

export class GcrWebsite implements WebsiteAdapter {
  readonly name = "gcr";
  readonly supports = { publish: false, update: false, delist: false, photos: false, readBack: false };

  async publish(_p: ListingPayload): Promise<{ outsideId: string }> { throw new NotConnectedError("website", WAITING); }
  async update(_id: string, _p: ListingPayload): Promise<void> { throw new NotConnectedError("website", WAITING); }
  async delist(_id: string): Promise<void> { throw new NotConnectedError("website", WAITING); }
  async isLive(_id: string): Promise<boolean | null> { return null; }
}
