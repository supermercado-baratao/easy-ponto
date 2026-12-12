ALTER TABLE "hours_bank_balances" ADD COLUMN "over_ceiling" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hours_bank_balances" ADD COLUMN "under_floor" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hours_bank_terminations" ADD COLUMN "over_ceiling" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hours_bank_terminations" ADD COLUMN "under_floor" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "bank_ceiling" integer;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "bank_floor" integer;