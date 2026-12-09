CREATE TABLE "schedule_acceptances" (
	"id" text PRIMARY KEY,
	"date" date NOT NULL,
	"user_id" text NOT NULL,
	"note" text,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "schedule_acceptances_user_id_date_key" UNIQUE("user_id","date")
);
--> statement-breakpoint
ALTER TABLE "schedule_acceptances" ADD CONSTRAINT "schedule_acceptances_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;