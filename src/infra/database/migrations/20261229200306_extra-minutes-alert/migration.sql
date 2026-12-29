ALTER TABLE "journey_rules" ADD COLUMN "extra_minutes_limit" integer DEFAULT 10;--> statement-breakpoint
ALTER TABLE "journey_rules" ADD COLUMN "extra_minutes_min_days" integer DEFAULT 3 NOT NULL;