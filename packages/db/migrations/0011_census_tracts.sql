CREATE TABLE "census_source" (
	"urban_area_slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"attribution" text NOT NULL,
	"version" text NOT NULL,
	"sha256" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "census_tract" (
	"urban_area_slug" text NOT NULL,
	"code" text NOT NULL,
	"dwellings" integer NOT NULL,
	"boundary" geometry(MultiPolygon, 4326) NOT NULL,
	CONSTRAINT "census_tract_urban_area_slug_code_pk" PRIMARY KEY("urban_area_slug","code"),
	CONSTRAINT "census_tract_dwellings_check" CHECK ("census_tract"."dwellings" >= 0)
);
--> statement-breakpoint
ALTER TABLE "census_source" ADD CONSTRAINT "census_source_urban_area_slug_urban_area_slug_fk" FOREIGN KEY ("urban_area_slug") REFERENCES "public"."urban_area"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "census_tract" ADD CONSTRAINT "census_tract_urban_area_slug_census_source_urban_area_slug_fk" FOREIGN KEY ("urban_area_slug") REFERENCES "public"."census_source"("urban_area_slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "census_tract_boundary_idx" ON "census_tract" USING gist ("boundary");