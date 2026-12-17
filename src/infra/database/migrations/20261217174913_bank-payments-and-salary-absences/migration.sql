CREATE TABLE "hours_bank_payments" (
	"id" text PRIMARY KEY,
	"date" date NOT NULL,
	"minutes" integer NOT NULL,
	"note" text,
	"user_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "salary_absences" (
	"id" text PRIMARY KEY,
	"date" date NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "salary_absences_user_id_date_key" UNIQUE("user_id","date")
);
--> statement-breakpoint
ALTER TABLE "hours_bank_balances" ADD COLUMN "paid" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hours_bank_terminations" ADD COLUMN "paid" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "bank_deadline_days" integer;--> statement-breakpoint
CREATE INDEX "hours_bank_payments_user_id_idx" ON "hours_bank_payments" ("user_id");--> statement-breakpoint
ALTER TABLE "hours_bank_payments" ADD CONSTRAINT "hours_bank_payments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "salary_absences" ADD CONSTRAINT "salary_absences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;