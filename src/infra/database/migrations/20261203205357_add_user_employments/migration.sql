CREATE TABLE "user_employments" (
	"id" text PRIMARY KEY,
	"admission_date" date,
	"dismissal_date" date NOT NULL,
	"dismissal_reason" text,
	"user_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "user_employments_user_id_dismissal_date_key" UNIQUE("user_id","dismissal_date"),
	CONSTRAINT "user_employments_dates_check" CHECK ("admission_date" is null or "admission_date" <= "dismissal_date")
);
--> statement-breakpoint
ALTER TABLE "hours_bank_balances" DROP CONSTRAINT "hours_bank_balances_closing_id_user_id_key";--> statement-breakpoint
ALTER TABLE "hours_bank_terminations" DROP CONSTRAINT "hours_bank_terminations_user_id_key";--> statement-breakpoint
ALTER TABLE "hours_bank_balances" ADD COLUMN "termination_end_date" date;--> statement-breakpoint
ALTER TABLE "hours_bank_balances" ADD CONSTRAINT "hours_bank_balances_closing_user_termination_key" UNIQUE NULLS NOT DISTINCT("closing_id","user_id","termination_end_date");--> statement-breakpoint
ALTER TABLE "hours_bank_terminations" ADD CONSTRAINT "hours_bank_terminations_user_id_end_date_key" UNIQUE("user_id","end_date");--> statement-breakpoint
ALTER TABLE "user_employments" ADD CONSTRAINT "user_employments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;