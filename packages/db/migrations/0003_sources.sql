CREATE TABLE "feed" (
	"url" text PRIMARY KEY NOT NULL,
	"source_slug" text NOT NULL,
	"kind" text NOT NULL,
	"schedule" text NOT NULL,
	"options" jsonb NOT NULL,
	"scanned_until" text
);
--> statement-breakpoint
CREATE TABLE "publication" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"url" text NOT NULL,
	"discovered_url" text NOT NULL,
	"source_slug" text NOT NULL,
	"title" text,
	"published_at" timestamp with time zone,
	"content" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "publication_url_unique" UNIQUE("url")
);
--> statement-breakpoint
CREATE TABLE "source" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "feed" ADD CONSTRAINT "feed_source_slug_source_slug_fk" FOREIGN KEY ("source_slug") REFERENCES "public"."source"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publication" ADD CONSTRAINT "publication_source_slug_source_slug_fk" FOREIGN KEY ("source_slug") REFERENCES "public"."source"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "publication_discovered_url_idx" ON "publication" USING btree ("discovered_url");