ALTER TABLE "incident" DROP CONSTRAINT "incident_status_check";--> statement-breakpoint
ALTER TABLE "incident" DROP CONSTRAINT "incident_review_reason_check";--> statement-breakpoint
ALTER TABLE "llm_spend" DROP CONSTRAINT "llm_spend_stage_check";--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "dismissal_reason" text;--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "geocoded_precision" text;--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "urban_area_slug" text;--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "possible_duplicate_of" uuid;--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "geocoded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "incident" ADD COLUMN "deduplicated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "incident" ADD CONSTRAINT "incident_urban_area_slug_urban_area_slug_fk" FOREIGN KEY ("urban_area_slug") REFERENCES "public"."urban_area"("slug") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incident" ADD CONSTRAINT "incident_possible_duplicate_of_incident_id_fk" FOREIGN KEY ("possible_duplicate_of") REFERENCES "public"."incident"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "incident_crime_type_occurred_on_idx" ON "incident" USING btree ("crime_type","occurred_on");--> statement-breakpoint
ALTER TABLE "incident" ADD CONSTRAINT "incident_dismissal_reason_check" CHECK ("incident"."dismissal_reason" IN ('outside_urban_area', 'ruled_out'));--> statement-breakpoint
ALTER TABLE "incident" ADD CONSTRAINT "incident_geocoded_precision_check" CHECK ("incident"."geocoded_precision" IN ('address', 'intersection', 'street', 'neighborhood', 'none'));--> statement-breakpoint
ALTER TABLE "incident" ADD CONSTRAINT "incident_status_check" CHECK ("incident"."status" IN ('confirmed', 'pending_review', 'dismissed'));--> statement-breakpoint
ALTER TABLE "incident" ADD CONSTRAINT "incident_review_reason_check" CHECK ("incident"."review_reason" IN ('other_type', 'unconfirmed_cause', 'possible_duplicate', 'unresolved_location'));--> statement-breakpoint
ALTER TABLE "llm_spend" ADD CONSTRAINT "llm_spend_stage_check" CHECK ("llm_spend"."stage" IN ('filter', 'classify', 'extract', 'deduplicate'));--> statement-breakpoint
-- The skeleton's seeded placeholder Incident has no Publication behind it; real Incidents replace it.
DELETE FROM "incident" WHERE NOT EXISTS (SELECT 1 FROM "incident_publication" WHERE "incident_publication"."incident_id" = "incident"."id");