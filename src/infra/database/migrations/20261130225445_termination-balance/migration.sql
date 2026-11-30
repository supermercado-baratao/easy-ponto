CREATE TABLE "hours_bank_terminations" (
	"id" text PRIMARY KEY,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"previous_balance" integer NOT NULL,
	"absence" integer NOT NULL,
	"salary_absence" integer NOT NULL,
	"salary_absence_days" integer NOT NULL,
	"lost_weekly_rests" integer NOT NULL,
	"holiday_rest" integer NOT NULL,
	"suppressed_break" integer NOT NULL,
	"night" jsonb NOT NULL,
	"lateness" integer NOT NULL,
	"compensation" integer NOT NULL,
	"overtime" jsonb NOT NULL,
	"adjustment" integer NOT NULL,
	"banked" integer NOT NULL,
	"expired" integer NOT NULL,
	"payable" jsonb NOT NULL,
	"final_balance" integer NOT NULL,
	"discount" integer NOT NULL,
	"negative_balance_treatment" text,
	"kept_hash" text,
	"user_id" text NOT NULL CONSTRAINT "hours_bank_terminations_user_id_key" UNIQUE,
	"company_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "termination_negative_balance" text DEFAULT 'waive' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "dismissal_date" date;--> statement-breakpoint
CREATE INDEX "hours_bank_terminations_company_id_idx" ON "hours_bank_terminations" ("company_id");--> statement-breakpoint
ALTER TABLE "hours_bank_terminations" ADD CONSTRAINT "hours_bank_terminations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "hours_bank_terminations" ADD CONSTRAINT "hours_bank_terminations_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE;