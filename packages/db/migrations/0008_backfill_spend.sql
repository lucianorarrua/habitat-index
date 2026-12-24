CREATE TABLE "llm_batch_request" (
	"request_hash" text PRIMARY KEY NOT NULL,
	"llm_batch_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "llm_batch" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" text,
	"stage" text NOT NULL,
	"model" text NOT NULL,
	"budget" text NOT NULL,
	"billed" boolean DEFAULT false NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "llm_batch_batch_id_unique" UNIQUE("batch_id"),
	CONSTRAINT "llm_batch_budget_check" CHECK ("llm_batch"."budget" IN ('monthly', 'backfill')),
	CONSTRAINT "llm_batch_stage_check" CHECK ("llm_batch"."stage" IN ('filter', 'classify', 'extract', 'deduplicate'))
);
--> statement-breakpoint
ALTER TABLE "llm_spend" ADD COLUMN "budget" text DEFAULT 'monthly' NOT NULL;--> statement-breakpoint
ALTER TABLE "publication" ADD COLUMN "from_historical_feed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "llm_batch_request" ADD CONSTRAINT "llm_batch_request_llm_batch_id_llm_batch_id_fk" FOREIGN KEY ("llm_batch_id") REFERENCES "public"."llm_batch"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "llm_batch_request_llm_batch_idx" ON "llm_batch_request" USING btree ("llm_batch_id");--> statement-breakpoint
ALTER TABLE "llm_spend" ADD CONSTRAINT "llm_spend_budget_check" CHECK ("llm_spend"."budget" IN ('monthly', 'backfill'));