import type { ListingPayload, WebsiteAdapter } from "./types";
import { RefusedError } from "../errors";

// A website in memory, for laptops, previews and tests.
export class FakeWebsite implements WebsiteAdapter {
  readonly name = "fake";
  readonly supports = { publish: true, update: true, delist: true, photos: true, readBack: true };
  live = new Map<string, ListingPayload>();
  refuseNext: string | null = null;
  private n = 0;

  private check() { if (this.refuseNext) { const m = this.refuseNext; this.refuseNext = null; throw new RefusedError("website", m, 422); } }
  async publish(p: ListingPayload) { this.check(); const id = `fake-${++this.n}`; this.live.set(id, structuredClone(p)); return { outsideId: id }; }
  async update(id: string, p: ListingPayload) { this.check(); if (!this.live.has(id)) throw new RefusedError("website", "No such listing", 404); this.live.set(id, structuredClone(p)); }
  async delist(id: string) { this.check(); this.live.delete(id); }
  async isLive(id: string) { return this.live.has(id); }
}
