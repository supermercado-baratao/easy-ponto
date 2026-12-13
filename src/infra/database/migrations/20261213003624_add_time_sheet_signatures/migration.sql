CREATE TABLE "time_sheet_signature_requests" (
	"id" text PRIMARY KEY,
	"month" date NOT NULL,
	"sent_by_id" text NOT NULL,
	"sent_by_name" text NOT NULL,
	"sent_at" timestamp(3) with time zone NOT NULL,
	"user_id" text NOT NULL,
	"company_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "time_sheet_signature_requests_user_id_month_key" UNIQUE("user_id","month")
);
--> statement-breakpoint
CREATE TABLE "time_sheet_signatures" (
	"id" text PRIMARY KEY,
	"agreed" boolean NOT NULL,
	"comment" text,
	"hash" text NOT NULL,
	"ip" text,
	"user_agent" text,
	"answered_at" timestamp(3) with time zone NOT NULL,
	"request_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "time_sheet_signature_requests_company_id_month_idx" ON "time_sheet_signature_requests" ("company_id","month");--> statement-breakpoint
CREATE INDEX "time_sheet_signatures_request_id_idx" ON "time_sheet_signatures" ("request_id");--> statement-breakpoint
ALTER TABLE "time_sheet_signature_requests" ADD CONSTRAINT "time_sheet_signature_requests_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "time_sheet_signature_requests" ADD CONSTRAINT "time_sheet_signature_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "time_sheet_signatures" ADD CONSTRAINT "time_sheet_signatures_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "time_sheet_signature_requests"("id") ON DELETE CASCADE;