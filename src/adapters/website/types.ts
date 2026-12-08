// The website adapter. Listing and delisting go through this one interface, so the site vendor can
// change (John wants to drop GCR; the company owns its domain) without touching the sold-car close.

export type ListingPayload = {
  stockNumber: string;      // the serial
  year: number | null;
  make: string;
  model: string;
  color: string | null;
  seats: number | null;
  power: string | null;
  battery: string | null;
  newOrUsed: string;
  priceCents: number;
  photos: string[];         // public URLs of the photos
  storeId: string;
};

export type WebsiteSupports = { publish: boolean; update: boolean; delist: boolean; photos: boolean; readBack: boolean };

export interface WebsiteAdapter {
  readonly name: string;
  readonly supports: WebsiteSupports;
  publish(p: ListingPayload): Promise<{ outsideId: string }>;
  update(outsideId: string, p: ListingPayload): Promise<void>;
  delist(outsideId: string): Promise<void>;
  /** true live, false gone, null when the site can't be read back. */
  isLive(outsideId: string): Promise<boolean | null>;
}
