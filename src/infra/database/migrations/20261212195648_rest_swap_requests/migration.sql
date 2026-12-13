ALTER TABLE "employee_requests" ADD COLUMN "new_rest_date" date;--> statement-breakpoint
ALTER TABLE "shift_adjustments" ADD COLUMN "employee_request_id" text;