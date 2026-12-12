ALTER TABLE "hours_bank_balances" ADD COLUMN "lost_holidays" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "hours_bank_terminations" ADD COLUMN "lost_holidays" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "weekly_rest_loss" text DEFAULT 'absence' NOT NULL;