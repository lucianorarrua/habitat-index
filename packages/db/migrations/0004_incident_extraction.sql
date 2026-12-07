CREATE TABLE "incident_publication" (
	"incident_id" uuid NOT NULL,
	"publication_id" uuid NOT NULL,
	CONSTRAINT "incident_publication_incident_id_publication_id_pk" PRIMARY KEY("incident_id","publication_id")
);
--> statement-breakpoint
CREATE TABLE "llm_spend" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"stage" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"cost_usd" numeric(12, 6) NOT NULL,
	"spent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "llm_spend_stage_check" CHECK ("llm_spend"."stage" IN ('filter', 'classify', 'extract'))
);
--> statement-breakpoint
CREATE TABLE "publication_assessment" (
	"publication_id" uuid PRIMARY KEY NOT NULL,
	"outcome" text NOT NULL,
	"discard_reason" text,
	"failure" text,
	"provenance" jsonb NOT NULL,
	"assessed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "publication_assessment_outcome_check" CHECK ("publication_assessment"."outcome" IN ('filtered_out', 'discarded', 'extracted', 'failed')),
	CONSTRAINT "publication_assessment_discard_reason_check" CHECK ("publication_assessment"."discard_reason" IN ('not_crime', 'aggregate', 'statistics', 'opinion', 'no_locatable_incident', 'road_accident', 'excluded_by_taxonomy', 'other'))
);
--> statement-breakpoint
ALTER TABLE "incident" ALTER COLUMN "location" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "occurred_on_approximate" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "location_text" text;--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "locality_hint" text;--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "neighborhood" text;--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "location_precision" text;--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "vehicle" text;--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "status" text DEFAULT 'confirmed' NOT NULL;--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "review_reason" text;--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "provenance" jsonb;--> statement-breakpoint
ALTER TABLE "incident_publication" ADD CONSTRAINT "incident_publication_incident_id_incident_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."incident"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incident_publication" ADD CONSTRAINT "incident_publication_publication_id_publication_id_fk" FOREIGN KEY ("publication_id") REFERENCES "public"."publication"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publication_assessment" ADD CONSTRAINT "publication_assessment_publication_id_publication_id_fk" FOREIGN KEY ("publication_id") REFERENCES "public"."publication"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "incident_publication_publication_idx" ON "incident_publication" USING btree ("publication_id");--> statement-breakpoint
CREATE INDEX "llm_spend_spent_at_idx" ON "llm_spend" USING btree ("spent_at");--> statement-breakpoint
ALTER TABLE "incident" ADD CONSTRAINT "incident_status_check" CHECK ("incident"."status" IN ('confirmed', 'pending_review'));--> statement-breakpoint
ALTER TABLE "incident" ADD CONSTRAINT "incident_location_precision_check" CHECK ("incident"."location_precision" IN ('address', 'intersection', 'street', 'neighborhood', 'none'));--> statement-breakpoint
ALTER TABLE "incident" ADD CONSTRAINT "incident_vehicle_check" CHECK ("incident"."vehicle" IN ('car', 'motorcycle'));--> statement-breakpoint
ALTER TABLE "incident" ADD CONSTRAINT "incident_review_reason_check" CHECK ("incident"."review_reason" IN ('other_type', 'unconfirmed_cause'));