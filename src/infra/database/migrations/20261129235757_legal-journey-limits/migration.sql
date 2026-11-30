ALTER TABLE "hours_bank_balances" ADD COLUMN "suppressed_break" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_rules" ADD COLUMN "min_break" integer DEFAULT 60 NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_rules" ADD COLUMN "min_rest_between_journeys" integer DEFAULT 660 NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_rules" ADD COLUMN "max_daily_overtime" integer DEFAULT 120 NOT NULL;