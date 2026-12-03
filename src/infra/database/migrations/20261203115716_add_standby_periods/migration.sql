CREATE TABLE "standby_periods" (
	"id" text PRIMARY KEY,
	"type" text NOT NULL,
	"starts_at" timestamp(3) with time zone NOT NULL,
	"ends_at" timestamp(3) with time zone NOT NULL,
	"meal_facility" boolean DEFAULT true NOT NULL,
	"note" text,
	"user_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hours_bank_balances" ADD COLUMN "on_call" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hours_bank_balances" ADD COLUMN "standby" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hours_bank_terminations" ADD COLUMN "on_call" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hours_bank_terminations" ADD COLUMN "standby" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "standby_periods_user_id_idx" ON "standby_periods" ("user_id");--> statement-breakpoint
ALTER TABLE "standby_periods" ADD CONSTRAINT "standby_periods_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;