CREATE TABLE "payroll_event_codes" (
	"id" text PRIMARY KEY,
	"event" text NOT NULL,
	"percentage" integer,
	"code" text NOT NULL,
	"company_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "payroll_event_codes_company_id_event_percentage_key" UNIQUE NULLS NOT DISTINCT("company_id","event","percentage")
);
--> statement-breakpoint
ALTER TABLE "payroll_event_codes" ADD CONSTRAINT "payroll_event_codes_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE;