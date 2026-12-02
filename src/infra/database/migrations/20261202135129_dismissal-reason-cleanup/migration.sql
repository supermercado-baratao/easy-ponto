ALTER TABLE "hours_bank_terminations" ADD COLUMN "dismissal_reason" text;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" DROP COLUMN "termination_negative_balance";--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ALTER COLUMN "termination_negative_balances" SET NOT NULL;