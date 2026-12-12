CREATE TABLE "employee_requests" (
	"id" text PRIMARY KEY,
	"type" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"time" integer,
	"punch_reason" text,
	"justification_type_id" text,
	"note" text,
	"reviewer_id" text,
	"reviewer_name" text,
	"reviewed_at" timestamp(3) with time zone,
	"review_note" text,
	"punch_record_id" text,
	"justification_id" text,
	"user_id" text NOT NULL,
	"company_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "justification_types" ADD COLUMN "requestable" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "employee_requests_company_id_status_idx" ON "employee_requests" ("company_id","status");--> statement-breakpoint
CREATE INDEX "employee_requests_user_id_idx" ON "employee_requests" ("user_id");--> statement-breakpoint
ALTER TABLE "employee_requests" ADD CONSTRAINT "employee_requests_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "employee_requests" ADD CONSTRAINT "employee_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "employee_requests" ADD CONSTRAINT "employee_requests_justification_type_id_fkey" FOREIGN KEY ("justification_type_id") REFERENCES "justification_types"("id") ON DELETE SET NULL;