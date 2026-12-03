CREATE TABLE "exception_absences" (
	"id" text PRIMARY KEY,
	"date" date NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "exception_absences_user_id_date_key" UNIQUE("user_id","date")
);
--> statement-breakpoint
ALTER TABLE "journey_regime_versions" ADD COLUMN "exception_basis" text;--> statement-breakpoint
ALTER TABLE "exception_absences" ADD CONSTRAINT "exception_absences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;