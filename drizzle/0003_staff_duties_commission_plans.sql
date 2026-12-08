CREATE TABLE "commission_plan" (
	"id" text PRIMARY KEY NOT NULL,
	"person_id" text NOT NULL,
	"terms" jsonb NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "duties" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "commission_plan" ADD CONSTRAINT "commission_plan_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_plan" ADD CONSTRAINT "commission_plan_decided_by_person_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "commission_plan_person" ON "commission_plan" USING btree ("person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "commission_plan_one_approved" ON "commission_plan" USING btree ("person_id") WHERE state = 'approved';--> statement-breakpoint
CREATE UNIQUE INDEX "commission_plan_one_pending" ON "commission_plan" USING btree ("person_id") WHERE state = 'pending';