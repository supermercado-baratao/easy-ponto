ALTER TABLE "journey_regime_versions" ADD COLUMN "part_time_overtime_destination" text DEFAULT 'pay' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "contract_variant" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "contract_weekly_minutes" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "birth_date" date;