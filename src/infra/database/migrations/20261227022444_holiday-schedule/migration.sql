ALTER TABLE "holidays" ADD COLUMN "schedule" text;--> statement-breakpoint
ALTER TABLE "holidays" ADD COLUMN "opens_at" integer;--> statement-breakpoint
ALTER TABLE "holidays" ADD COLUMN "closes_at" integer;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "holiday_schedule" text;