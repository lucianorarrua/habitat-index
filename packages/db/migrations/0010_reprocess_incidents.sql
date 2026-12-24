CREATE TABLE "distinct_incident" (
	"incident_id" uuid NOT NULL,
	"other_id" uuid NOT NULL,
	CONSTRAINT "distinct_incident_incident_id_other_id_pk" PRIMARY KEY("incident_id","other_id"),
	CONSTRAINT "distinct_incident_order_check" CHECK ("distinct_incident"."incident_id" < "distinct_incident"."other_id")
);
--> statement-breakpoint
CREATE TABLE "duplicate_verdict" (
	"question_hash" text PRIMARY KEY NOT NULL,
	"judge" text NOT NULL,
	"verdict" text NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "duplicate_verdict_check" CHECK ("duplicate_verdict"."verdict" IN ('same', 'different', 'unsure'))
);
--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "distinct_incident" ADD CONSTRAINT "distinct_incident_incident_id_incident_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."incident"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "distinct_incident" ADD CONSTRAINT "distinct_incident_other_id_incident_id_fk" FOREIGN KEY ("other_id") REFERENCES "public"."incident"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "distinct_incident_other_idx" ON "distinct_incident" USING btree ("other_id");