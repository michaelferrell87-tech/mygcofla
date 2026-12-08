CREATE TABLE "extended_warranty" (
	"id" text PRIMARY KEY NOT NULL,
	"unit_id" text NOT NULL,
	"serial" text NOT NULL,
	"deal_id" text,
	"customer_id" text,
	"provider" text NOT NULL,
	"policy_number" text NOT NULL,
	"coverage" text,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"term_months" integer,
	"price_cents" integer,
	"notice_state" text DEFAULT 'draft' NOT NULL,
	"notice_approved_by" text,
	"notice_approved_at" timestamp with time zone,
	"notice_sent_by" text,
	"notice_sent_at" timestamp with time zone,
	"end_reminder_sent_at" timestamp with time zone,
	"added_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "extended_warranty" ADD CONSTRAINT "extended_warranty_unit_id_unit_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."unit"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extended_warranty" ADD CONSTRAINT "extended_warranty_deal_id_deal_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deal"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extended_warranty" ADD CONSTRAINT "extended_warranty_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ext_warranty_policy" ON "extended_warranty" USING btree ("provider","policy_number");--> statement-breakpoint
CREATE INDEX "ext_warranty_serial" ON "extended_warranty" USING btree ("serial");