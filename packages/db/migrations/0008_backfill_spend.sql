CREATE TABLE "llm_batch" (
	"requests_hash" text PRIMARY KEY NOT NULL,
	"batch_id" text NOT NULL,
	"billed" boolean DEFAULT false NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "llm_spend" ADD COLUMN "budget" text DEFAULT 'monthly' NOT NULL;--> statement-breakpoint
ALTER TABLE "llm_spend" ADD CONSTRAINT "llm_spend_budget_check" CHECK ("llm_spend"."budget" IN ('monthly', 'backfill'));