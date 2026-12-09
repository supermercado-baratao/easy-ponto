ALTER TABLE "journey_regime_versions" ADD COLUMN "paid_break_max" integer;--> statement-breakpoint
ALTER TABLE "journey_rules" ADD COLUMN "max_paid_break" integer DEFAULT 20 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "paid_break_exempt" boolean DEFAULT false NOT NULL;