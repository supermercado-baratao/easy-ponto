ALTER TABLE "journey_regime_versions" ADD COLUMN "bank_basis" text;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ALTER COLUMN "bank_deadline_mode" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ALTER COLUMN "bank_deadline_mode" DROP NOT NULL;