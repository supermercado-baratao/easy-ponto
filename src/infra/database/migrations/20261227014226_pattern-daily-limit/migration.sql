ALTER TABLE "shift_patterns" ADD COLUMN "daily_limit" integer;--> statement-breakpoint
ALTER TABLE "journey_rules" ALTER COLUMN "max_daily_journey" SET DEFAULT 480;