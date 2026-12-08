// MyGCOFLA's tables. The unit (one cart, one full serial) is the center: deals, owner records,
// floor plan lines, listings and warranty registrations all point at it. Every table that holds
// store work carries store_id from day one (SSP was hard-coded to one store; we have four).
//
// Money is kept in whole cents (integer) so totals never drift from float rounding.
// Statuses that can be worked out (where a unit is, whether a deal is confirmed) are computed in
// src/lib/status.ts and not stored, as SSP's lib/orderstatus.js does.

import {
  pgTable, text, integer, boolean, timestamp, date, jsonb, uniqueIndex, index, serial, pgEnum,
} from "drizzle-orm/pg-core";

const id = () => text("id").primaryKey();
const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updated = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const roleEnum = pgEnum("role", ["owner", "manager", "sales", "office", "shop"]);

export const stores = pgTable("store", {
  id: id(),                                   // "westlake", "bossier", "baton-rouge", "new-orleans"
  name: text("name").notNull(),
  lightspeedShopId: text("lightspeed_shop_id"),
  phone: text("phone"),                       // shown on the public QR page
  created: created(),
});

export const people = pgTable("person", {
  id: id(),
  name: text("name").notNull(),
  email: text("email"),                       // gcofla.com account for Microsoft sign-in
  role: roleEnum("role").notNull(),
  storeId: text("store_id").references(() => stores.id),
  lightspeedEmployeeId: text("lightspeed_employee_id"),
  pinHash: text("pin_hash"),                  // shop phones only
  canSeeCommission: boolean("can_see_commission").notNull().default(false),
  active: boolean("active").notNull().default(true),
  created: created(),
}, (t) => [uniqueIndex("person_email").on(t.email)]);

export const units = pgTable("unit", {
  id: id(),
  serial: text("serial").notNull(),           // the full serial, as stamped
  storeId: text("store_id").notNull().references(() => stores.id),
  make: text("make").notNull(),               // Club Car, HuntVe, MadJax, Kawasaki...
  model: text("model").notNull(),
  modelYear: integer("model_year"),           // its own checked field, never guessed from the serial
  seats: integer("seats"),
  power: text("power"),                       // gas, lithium, lead acid
  battery: text("battery"),
  color: text("color"),
  isLsv: boolean("is_lsv").notNull().default(false),
  newOrUsed: text("new_or_used").notNull().default("new"),
  // where the cart is in its life; "sold" is set by Mark sold only
  state: text("state").notNull().default("in_stock"),   // in_stock | held | sold | rental_fleet | loaner | service
  zone: text("zone"),
  costCents: integer("cost_cents"),           // invoice base
  prepCents: integer("prep_cents").notNull().default(0),
  priceCents: integer("price_cents"),
  photos: jsonb("photos").$type<string[]>().notNull().default([]),
  lightspeedItemId: text("lightspeed_item_id"),
  motorcodeProfileId: text("motorcode_profile_id"),     // only while stickers still open Motorcode
  intakeId: text("intake_id"),
  version: integer("version").notNull().default(1),     // row version: every write checks it
  created: created(),
  updated: updated(),
}, (t) => [uniqueIndex("unit_serial").on(t.serial), index("unit_store_state").on(t.storeId, t.state)]);

export const intakes = pgTable("intake", {
  id: id(),
  storeId: text("store_id").notNull().references(() => stores.id),
  vendor: text("vendor").notNull(),
  invoiceNumber: text("invoice_number").notNull(),
  invoiceDate: date("invoice_date"),
  pdfBlobUrl: text("pdf_blob_url"),
  lines: jsonb("lines").$type<IntakeLine[]>().notNull().default([]),
  createdBy: text("created_by"),
  created: created(),
}, (t) => [uniqueIndex("intake_vendor_invoice").on(t.vendor, t.invoiceNumber)]);

export type IntakeLine = { serial: string; make: string; model: string; modelYear?: number | null; color?: string | null; seats?: number | null; power?: string | null; costCents: number };

export const floorplanLines = pgTable("floorplan_line", {
  id: id(),
  unitId: text("unit_id").notNull().references(() => units.id),
  storeId: text("store_id").notNull().references(() => stores.id),
  lender: text("lender").notNull(),           // "DLL Finance" today
  account: text("account"),
  transactionNumber: text("transaction_number"),
  floorDate: date("floor_date").notNull(),
  financedCents: integer("financed_cents").notNull(),
  interestStart: date("interest_start"),
  rateNote: text("rate_note"),                // e.g. "1-month Term SOFR + 4.50%"
  curtailments: jsonb("curtailments").$type<Curtailment[]>().notNull().default([]),
  // payoff: none until sold, then due -> sent_to_bank -> cleared (DLL's "Sent to Bank" means scheduled, not paid)
  payoffState: text("payoff_state").notNull().default("none"),
  payoffCents: integer("payoff_cents"),
  payoffSentAt: timestamp("payoff_sent_at", { withTimezone: true }),
  payoffClearedAt: timestamp("payoff_cleared_at", { withTimezone: true }),
  sourcePage: text("source_page"),            // which statement page this line was read from
  confirmedBy: text("confirmed_by"),          // a person confirms each new line read from a PDF
  created: created(),
}, (t) => [uniqueIndex("floorplan_unit_txn").on(t.unitId, t.transactionNumber)]);

export type Curtailment = { due: string; amountCents: number; paidAt?: string | null };

export const listings = pgTable("listing", {
  id: id(),
  unitId: text("unit_id").notNull().references(() => units.id),
  website: text("website").notNull(),         // adapter name: "gcr", "fake", later the next vendor
  outsideId: text("outside_id"),
  state: text("state").notNull().default("draft"),   // draft | live | delisted | error
  sentPriceCents: integer("sent_price_cents"),
  sentPhotos: jsonb("sent_photos").$type<string[]>().notNull().default([]),
  lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
  lastError: text("last_error"),
  created: created(),
}, (t) => [uniqueIndex("listing_unit_site").on(t.unitId, t.website)]);

export const customers = pgTable("customer", {
  id: id(),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("retail"),    // retail, course, apartment, government, school, wholesaler
  email: text("email"),
  phone: text("phone"),
  stateContract: boolean("state_contract").notNull().default(false),
  lightspeedCustomerId: text("lightspeed_customer_id"),
  created: created(),
}, (t) => [uniqueIndex("customer_ls").on(t.lightspeedCustomerId)]);

// The cart's QR sticker. The code is printed on the sticker and opens /q/<code>, whoever scans it.
export const qrCodes = pgTable("qr_code", {
  code: text("code").primaryKey(),
  unitId: text("unit_id").notNull().references(() => units.id),
  printedAt: timestamp("printed_at", { withTimezone: true }),
  created: created(),
}, (t) => [uniqueIndex("qr_unit").on(t.unitId)]);

// Who owns the cart, as a chain: store -> customer, customer -> customer. Replaces Motorcode transfers.
export const ownerRecords = pgTable("owner_record", {
  id: id(),
  unitId: text("unit_id").notNull().references(() => units.id),
  fromCustomerId: text("from_customer_id"),   // null = from the store
  toCustomerId: text("to_customer_id").notNull().references(() => customers.id),
  dealId: text("deal_id"),
  transferredAt: timestamp("transferred_at", { withTimezone: true }).notNull().defaultNow(),
  current: boolean("current").notNull().default(true),
  // a private link token the owner can use to see their own cart's page with their name on it
  ownerToken: text("owner_token").notNull(),
  created: created(),
}, (t) => [index("owner_unit").on(t.unitId)]);

export const deals = pgTable("deal", {
  id: id(),
  storeId: text("store_id").notNull().references(() => stores.id),
  customerId: text("customer_id").notNull().references(() => customers.id),
  salespersonId: text("salesperson_id").notNull().references(() => people.id),
  lightspeedSaleId: text("lightspeed_sale_id"),
  quoteMachineInvoice: text("quotemachine_invoice"),
  status: text("status").notNull().default("sold"),   // quote | approved | sold | voided  (confirmed is worked out)
  financeApproved: boolean("finance_approved").notNull().default(false),
  // whole sale, tax excluded: commission never counts sales tax (the Lucky Services mistake)
  saleSubtotalCents: integer("sale_subtotal_cents").notNull(),
  taxCents: integer("tax_cents").notNull().default(0),
  saleTotalCents: integer("sale_total_cents").notNull(),
  discountCents: integer("discount_cents").notNull().default(0),
  batteryAddOn: boolean("battery_add_on").notNull().default(false),
  lsvTires: boolean("lsv_tires").notNull().default(false),
  soldAt: timestamp("sold_at", { withTimezone: true }).notNull().defaultNow(),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  version: integer("version").notNull().default(1),
  created: created(),
}, (t) => [uniqueIndex("deal_ls_sale").on(t.lightspeedSaleId)]);

export const dealUnits = pgTable("deal_unit", {
  dealId: text("deal_id").notNull().references(() => deals.id),
  unitId: text("unit_id").notNull().references(() => units.id),
  lineCents: integer("line_cents").notNull(),
}, (t) => [uniqueIndex("deal_unit_pk").on(t.dealId, t.unitId)]);

export const payments = pgTable("payment", {
  id: id(),
  dealId: text("deal_id").notNull().references(() => deals.id),
  source: text("source").notNull(),            // lightspeed | quotemachine | check | ach | finance | zapier
  outsideId: text("outside_id"),               // the source's own id: one payment counted once
  amountCents: integer("amount_cents").notNull(),
  receivedOn: date("received_on"),
  state: text("state").notNull().default("pending"),   // pending | cleared | voided
  markedBy: text("marked_by"),
  created: created(),
}, (t) => [uniqueIndex("payment_source_outside").on(t.source, t.outsideId)]);

export const deqEntries = pgTable("deq_entry", {
  id: id(),
  dealId: text("deal_id").notNull().references(() => deals.id),
  unitId: text("unit_id").notNull().references(() => units.id),
  storeId: text("store_id").notNull().references(() => stores.id),
  saleDate: date("sale_date").notNull(),
  serial: text("serial").notNull(),
  model: text("model").notNull(),
  customerName: text("customer_name").notNull(),
  salesperson: text("salesperson").notNull(),
  saleCents: integer("sale_cents").notNull(),
  costCents: integer("cost_cents").notNull(),
  gpCents: integer("gp_cents").notNull(),
  lsvTires: boolean("lsv_tires").notNull().default(false),
  floorplanToPayCents: integer("floorplan_to_pay_cents"),
  workbookState: text("workbook_state").notNull().default("waiting"),   // waiting | appended | not_connected
  created: created(),
}, (t) => [uniqueIndex("deq_deal_unit").on(t.dealId, t.unitId)]);

export const commissionLines = pgTable("commission_line", {
  id: id(),
  dealId: text("deal_id").notNull().references(() => deals.id),
  personId: text("person_id").notNull().references(() => people.id),
  rule: text("rule").notNull(),                // which rule made the amount, in words
  baseCents: integer("base_cents").notNull(),
  amountCents: integer("amount_cents"),        // null = no rule covers it yet: shows on the exception list
  week: date("week"),                          // the Wednesday it is paid
  state: text("state").notNull().default("waiting_on_funds"),   // waiting_on_funds | ready | needs_rule | approved | paid
  created: created(),
}, (t) => [uniqueIndex("commission_deal_person").on(t.dealId, t.personId)]);

export const warrantyRegistrations = pgTable("warranty_registration", {
  id: id(),
  unitId: text("unit_id").notNull().references(() => units.id),
  dealId: text("deal_id").references(() => deals.id),
  make: text("make").notNull(),
  how: text("how").notNull(),                  // portal | api | paper | unknown
  portal: text("portal"),
  fields: jsonb("fields").$type<Record<string, string>>().notNull().default({}),
  formPrintedAt: timestamp("form_printed_at", { withTimezone: true }),
  registeredBy: text("registered_by"),
  registeredAt: timestamp("registered_at", { withTimezone: true }),
  deadline: date("deadline"),
  created: created(),
}, (t) => [uniqueIndex("warranty_unit_deal_make").on(t.unitId, t.dealId, t.make)]);

// Store rules, edited on an admin screen and logged, so a rule changes without a deploy.
export const rules = pgTable("rule", {
  storeId: text("store_id").notNull(),         // "*" = every store
  key: text("key").notNull(),
  value: jsonb("value").notNull(),
  note: text("note"),
  updatedBy: text("updated_by"),
  updated: updated(),
}, (t) => [uniqueIndex("rule_store_key").on(t.storeId, t.key)]);

// One journal for every step that reaches outside the app (Lightspeed, website, Graph, Zapier, Chrome).
// From Work-Hub's queue: claim, before external, after external. An unclear result stays "uncertain"
// and is never retried blindly; a person or a read-back settles it.
export const journal = pgTable("journal", {
  key: text("key").primaryKey(),               // idempotency key, e.g. "deal_x:website_delist"
  system: text("system").notNull(),
  action: text("action").notNull(),
  subject: text("subject"),                    // the record it is about, e.g. "unit:abc"
  state: text("state").notNull(),              // waiting | claimed | done | failed | uncertain | not_connected | skipped
  attempts: integer("attempts").notNull().default(0),
  request: jsonb("request"),
  result: jsonb("result"),
  error: text("error"),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  created: created(),
}, (t) => [index("journal_subject").on(t.subject), index("journal_state").on(t.state)]);

// Every raw post from Zapier is kept and can be replayed (SSP's QuoteMachine hook pattern).
export const hookPosts = pgTable("hook_post", {
  id: serial("id").primaryKey(),
  hook: text("hook").notNull(),
  body: jsonb("body").notNull(),
  dedupeKey: text("dedupe_key"),
  handled: boolean("handled").notNull().default(false),
  error: text("error"),
  created: created(),
}, (t) => [uniqueIndex("hook_dedupe").on(t.hook, t.dedupeKey)]);

// Who changed what. Money corrections are struck through here, never deleted.
export const auditEvents = pgTable("audit_event", {
  id: serial("id").primaryKey(),
  actor: text("actor").notNull(),
  subject: text("subject").notNull(),
  action: text("action").notNull(),
  before: jsonb("before"),
  after: jsonb("after"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("audit_subject").on(t.subject)]);
