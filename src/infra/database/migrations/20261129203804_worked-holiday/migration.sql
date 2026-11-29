ALTER TABLE "hours_bank_balances" ADD COLUMN "holiday_rest" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "holiday_treatment" text DEFAULT 'overtime' NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "holiday_rest_mode" text;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "holiday_rest_minutes" integer;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "holiday_limit" integer;