CREATE TABLE "device_commands" (
	"id" text PRIMARY KEY,
	"kind" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"user_id" text,
	"pis" text,
	"started_at" timestamp(3) with time zone,
	"finished_at" timestamp(3) with time zone,
	"error_message" text,
	"error_action" text,
	"requested_by_id" text,
	"requested_by_name" text NOT NULL,
	"company_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "on_device" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "device_commands_company_id_status_idx" ON "device_commands" ("company_id","status");--> statement-breakpoint
CREATE INDEX "device_commands_company_id_user_id_created_at_idx" ON "device_commands" ("company_id","user_id","created_at");--> statement-breakpoint
ALTER TABLE "device_commands" ADD CONSTRAINT "device_commands_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "device_commands" ADD CONSTRAINT "device_commands_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE;