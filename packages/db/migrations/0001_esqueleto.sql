CREATE TABLE "incident" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"crime_type" text NOT NULL,
	"occurred_on" date NOT NULL,
	"location" geometry(point, 4326) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "urban_area" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"polygon" geometry(MultiPolygon, 4326) NOT NULL
);
--> statement-breakpoint
CREATE INDEX "incident_location_idx" ON "incident" USING gist ("location");--> statement-breakpoint
CREATE INDEX "urban_area_polygon_idx" ON "urban_area" USING gist ("polygon");