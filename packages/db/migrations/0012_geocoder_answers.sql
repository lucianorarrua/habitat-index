CREATE TABLE "geocoder_answer" (
	"request_hash" text PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"status" integer NOT NULL,
	"body" text NOT NULL,
	"found" boolean NOT NULL,
	"answered_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "request_slot" (
	"host" text PRIMARY KEY NOT NULL,
	"reserved_for" timestamp with time zone NOT NULL
);
