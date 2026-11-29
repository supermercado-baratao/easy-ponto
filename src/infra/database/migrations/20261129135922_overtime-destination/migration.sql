ALTER TABLE "hours_bank_balances" ADD COLUMN "banked" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hours_bank_balances" ADD COLUMN "expired" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hours_bank_balances" ADD COLUMN "payable" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "hours_bank_balances" ADD COLUMN "lots" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "overtime_destination" text DEFAULT 'bank' NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "overtime_policies" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "bank_deadline_mode" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "bank_deadline_months" integer;