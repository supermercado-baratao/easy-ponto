ALTER TABLE "hours_bank_balances" ADD COLUMN "night" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "night_work" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "night_start" integer;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "night_end" integer;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "night_reduced_hour" boolean;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "night_percentage" integer;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "night_extension" boolean;