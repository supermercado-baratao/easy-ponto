CREATE TABLE "journey_regime_versions" (
	"id" text PRIMARY KEY,
	"start_date" date NOT NULL,
	"daily_limit" integer NOT NULL,
	"weekly_limit" integer NOT NULL,
	"weekly_limit_mode" text NOT NULL,
	"weekly_rests" integer NOT NULL,
	"sunday_rest_interval" integer NOT NULL,
	"women_sunday_rest_interval" integer NOT NULL,
	"company_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "journey_regime_versions_company_id_start_date_key" UNIQUE("company_id","start_date")
);
--> statement-breakpoint
ALTER TABLE "shift_patterns" ADD COLUMN "monthly_compensation" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "journey_regime_versions_company_id_idx" ON "journey_regime_versions" ("company_id");--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD CONSTRAINT "journey_regime_versions_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE;