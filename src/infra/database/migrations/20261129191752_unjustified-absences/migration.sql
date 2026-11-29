ALTER TABLE "hours_bank_balances" ADD COLUMN "salary_absence" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hours_bank_balances" ADD COLUMN "salary_absence_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hours_bank_balances" ADD COLUMN "lost_weekly_rests" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "absence_treatment" text DEFAULT 'bank' NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "absence_fallback" text;--> statement-breakpoint
ALTER TABLE "shift_adjustments" ADD COLUMN "linked_date" date;