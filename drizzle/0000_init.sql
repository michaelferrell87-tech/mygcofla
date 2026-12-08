CREATE TYPE "public"."role" AS ENUM('owner', 'manager', 'sales', 'office', 'shop');--> statement-breakpoint
CREATE TABLE "audit_event" (
	"id" serial PRIMARY KEY NOT NULL,
	"actor" text NOT NULL,
	"subject" text NOT NULL,
	"action" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commission_line" (
	"id" text PRIMARY KEY NOT NULL,
	"deal_id" text NOT NULL,
	"person_id" text NOT NULL,
	"rule" text NOT NULL,
	"base_cents" integer NOT NULL,
	"amount_cents" integer,
	"week" date,
	"state" text DEFAULT 'waiting_on_funds' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customer" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'retail' NOT NULL,
	"email" text,
	"phone" text,
	"state_contract" boolean DEFAULT false NOT NULL,
	"lightspeed_customer_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deal_unit" (
	"deal_id" text NOT NULL,
	"unit_id" text NOT NULL,
	"line_cents" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deal" (
	"id" text PRIMARY KEY NOT NULL,
	"store_id" text NOT NULL,
	"customer_id" text NOT NULL,
	"salesperson_id" text NOT NULL,
	"lightspeed_sale_id" text,
	"quotemachine_invoice" text,
	"status" text DEFAULT 'sold' NOT NULL,
	"finance_approved" boolean DEFAULT false NOT NULL,
	"sale_subtotal_cents" integer NOT NULL,
	"tax_cents" integer DEFAULT 0 NOT NULL,
	"sale_total_cents" integer NOT NULL,
	"discount_cents" integer DEFAULT 0 NOT NULL,
	"battery_add_on" boolean DEFAULT false NOT NULL,
	"lsv_tires" boolean DEFAULT false NOT NULL,
	"sold_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deq_entry" (
	"id" text PRIMARY KEY NOT NULL,
	"deal_id" text NOT NULL,
	"unit_id" text NOT NULL,
	"store_id" text NOT NULL,
	"sale_date" date NOT NULL,
	"serial" text NOT NULL,
	"model" text NOT NULL,
	"customer_name" text NOT NULL,
	"salesperson" text NOT NULL,
	"sale_cents" integer NOT NULL,
	"cost_cents" integer NOT NULL,
	"gp_cents" integer NOT NULL,
	"lsv_tires" boolean DEFAULT false NOT NULL,
	"floorplan_to_pay_cents" integer,
	"workbook_state" text DEFAULT 'waiting' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "floorplan_line" (
	"id" text PRIMARY KEY NOT NULL,
	"unit_id" text NOT NULL,
	"store_id" text NOT NULL,
	"lender" text NOT NULL,
	"account" text,
	"transaction_number" text,
	"floor_date" date NOT NULL,
	"financed_cents" integer NOT NULL,
	"interest_start" date,
	"rate_note" text,
	"curtailments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"payoff_state" text DEFAULT 'none' NOT NULL,
	"payoff_cents" integer,
	"payoff_sent_at" timestamp with time zone,
	"payoff_cleared_at" timestamp with time zone,
	"source_page" text,
	"confirmed_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hook_post" (
	"id" serial PRIMARY KEY NOT NULL,
	"hook" text NOT NULL,
	"body" jsonb NOT NULL,
	"dedupe_key" text,
	"handled" boolean DEFAULT false NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "intake" (
	"id" text PRIMARY KEY NOT NULL,
	"store_id" text NOT NULL,
	"vendor" text NOT NULL,
	"invoice_number" text NOT NULL,
	"invoice_date" date,
	"pdf_blob_url" text,
	"lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "journal" (
	"key" text PRIMARY KEY NOT NULL,
	"system" text NOT NULL,
	"action" text NOT NULL,
	"subject" text,
	"state" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"request" jsonb,
	"result" jsonb,
	"error" text,
	"claimed_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "listing" (
	"id" text PRIMARY KEY NOT NULL,
	"unit_id" text NOT NULL,
	"website" text NOT NULL,
	"outside_id" text,
	"state" text DEFAULT 'draft' NOT NULL,
	"sent_price_cents" integer,
	"sent_photos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"last_sync_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "owner_record" (
	"id" text PRIMARY KEY NOT NULL,
	"unit_id" text NOT NULL,
	"from_customer_id" text,
	"to_customer_id" text NOT NULL,
	"deal_id" text,
	"transferred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"current" boolean DEFAULT true NOT NULL,
	"owner_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment" (
	"id" text PRIMARY KEY NOT NULL,
	"deal_id" text NOT NULL,
	"source" text NOT NULL,
	"outside_id" text,
	"amount_cents" integer NOT NULL,
	"received_on" date,
	"state" text DEFAULT 'pending' NOT NULL,
	"marked_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "person" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text,
	"role" "role" NOT NULL,
	"store_id" text,
	"lightspeed_employee_id" text,
	"pin_hash" text,
	"can_see_commission" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "qr_code" (
	"code" text PRIMARY KEY NOT NULL,
	"unit_id" text NOT NULL,
	"printed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rule" (
	"store_id" text NOT NULL,
	"key" text NOT NULL,
	"value" jsonb NOT NULL,
	"note" text,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "store" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"lightspeed_shop_id" text,
	"phone" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "unit" (
	"id" text PRIMARY KEY NOT NULL,
	"serial" text NOT NULL,
	"store_id" text NOT NULL,
	"make" text NOT NULL,
	"model" text NOT NULL,
	"model_year" integer,
	"seats" integer,
	"power" text,
	"battery" text,
	"color" text,
	"is_lsv" boolean DEFAULT false NOT NULL,
	"new_or_used" text DEFAULT 'new' NOT NULL,
	"state" text DEFAULT 'in_stock' NOT NULL,
	"zone" text,
	"cost_cents" integer,
	"prep_cents" integer DEFAULT 0 NOT NULL,
	"price_cents" integer,
	"photos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"lightspeed_item_id" text,
	"motorcode_profile_id" text,
	"intake_id" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "warranty_registration" (
	"id" text PRIMARY KEY NOT NULL,
	"unit_id" text NOT NULL,
	"deal_id" text,
	"make" text NOT NULL,
	"how" text NOT NULL,
	"portal" text,
	"fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"form_printed_at" timestamp with time zone,
	"registered_by" text,
	"registered_at" timestamp with time zone,
	"deadline" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "commission_line" ADD CONSTRAINT "commission_line_deal_id_deal_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deal"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_line" ADD CONSTRAINT "commission_line_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_unit" ADD CONSTRAINT "deal_unit_deal_id_deal_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deal"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_unit" ADD CONSTRAINT "deal_unit_unit_id_unit_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."unit"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal" ADD CONSTRAINT "deal_store_id_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal" ADD CONSTRAINT "deal_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal" ADD CONSTRAINT "deal_salesperson_id_person_id_fk" FOREIGN KEY ("salesperson_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deq_entry" ADD CONSTRAINT "deq_entry_deal_id_deal_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deal"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deq_entry" ADD CONSTRAINT "deq_entry_unit_id_unit_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."unit"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deq_entry" ADD CONSTRAINT "deq_entry_store_id_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "floorplan_line" ADD CONSTRAINT "floorplan_line_unit_id_unit_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."unit"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "floorplan_line" ADD CONSTRAINT "floorplan_line_store_id_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intake" ADD CONSTRAINT "intake_store_id_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing" ADD CONSTRAINT "listing_unit_id_unit_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."unit"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_record" ADD CONSTRAINT "owner_record_unit_id_unit_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."unit"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_record" ADD CONSTRAINT "owner_record_to_customer_id_customer_id_fk" FOREIGN KEY ("to_customer_id") REFERENCES "public"."customer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_deal_id_deal_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deal"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_store_id_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qr_code" ADD CONSTRAINT "qr_code_unit_id_unit_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."unit"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit" ADD CONSTRAINT "unit_store_id_store_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."store"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warranty_registration" ADD CONSTRAINT "warranty_registration_unit_id_unit_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."unit"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warranty_registration" ADD CONSTRAINT "warranty_registration_deal_id_deal_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deal"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_subject" ON "audit_event" USING btree ("subject");--> statement-breakpoint
CREATE UNIQUE INDEX "commission_deal_person" ON "commission_line" USING btree ("deal_id","person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_ls" ON "customer" USING btree ("lightspeed_customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "deal_unit_pk" ON "deal_unit" USING btree ("deal_id","unit_id");--> statement-breakpoint
CREATE UNIQUE INDEX "deal_ls_sale" ON "deal" USING btree ("lightspeed_sale_id");--> statement-breakpoint
CREATE UNIQUE INDEX "deq_deal_unit" ON "deq_entry" USING btree ("deal_id","unit_id");--> statement-breakpoint
CREATE UNIQUE INDEX "floorplan_unit_txn" ON "floorplan_line" USING btree ("unit_id","transaction_number");--> statement-breakpoint
CREATE UNIQUE INDEX "hook_dedupe" ON "hook_post" USING btree ("hook","dedupe_key");--> statement-breakpoint
CREATE UNIQUE INDEX "intake_vendor_invoice" ON "intake" USING btree ("vendor","invoice_number");--> statement-breakpoint
CREATE INDEX "journal_subject" ON "journal" USING btree ("subject");--> statement-breakpoint
CREATE INDEX "journal_state" ON "journal" USING btree ("state");--> statement-breakpoint
CREATE UNIQUE INDEX "listing_unit_site" ON "listing" USING btree ("unit_id","website");--> statement-breakpoint
CREATE INDEX "owner_unit" ON "owner_record" USING btree ("unit_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_source_outside" ON "payment" USING btree ("source","outside_id");--> statement-breakpoint
CREATE UNIQUE INDEX "person_email" ON "person" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "qr_unit" ON "qr_code" USING btree ("unit_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rule_store_key" ON "rule" USING btree ("store_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "unit_serial" ON "unit" USING btree ("serial");--> statement-breakpoint
CREATE INDEX "unit_store_state" ON "unit" USING btree ("store_id","state");--> statement-breakpoint
CREATE UNIQUE INDEX "warranty_unit_deal_make" ON "warranty_registration" USING btree ("unit_id","deal_id","make");