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
	"spent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "publication_assessment" (
	"publication_id" uuid PRIMARY KEY NOT NULL,
	"outcome" text NOT NULL,
	"discard_reason" text,
	"failure" text,
	"provenance" jsonb NOT NULL,
	"assessed_at" timestamp with time zone DEFAULT now() NOT NULL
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
ALTER TABLE "incident" ADD CONSTRAINT "incident_status_check" CHECK ("incident"."status" IN ('confirmed', 'pending_review'));