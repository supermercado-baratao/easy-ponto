CREATE TABLE "nursing_break_periods" (
	"id" text PRIMARY KEY,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"break_times" integer[] NOT NULL,
	"note" text,
	"user_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "nursing_break_periods_dates_check" CHECK ("start_date" <= "end_date"),
	CONSTRAINT "nursing_break_periods_break_times_check" CHECK (cardinality("break_times") between 1 and 2)
);
--> statement-breakpoint
CREATE INDEX "nursing_break_periods_user_id_idx" ON "nursing_break_periods" ("user_id");--> statement-breakpoint
ALTER TABLE "nursing_break_periods" ADD CONSTRAINT "nursing_break_periods_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;