CREATE TABLE "device_users" (
	"id" text PRIMARY KEY,
	"device_id" text NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "device_users_device_id_user_id_key" UNIQUE("device_id","user_id")
);
--> statement-breakpoint
DROP INDEX "synchronizations_company_id_request_id_key";--> statement-breakpoint
ALTER TABLE "device_commands" ADD COLUMN "device_id" text;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "name" text DEFAULT 'Relógio de ponto' NOT NULL;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "ip" text;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "login" text;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "password" text;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "session_token" text;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "sync_start_date" date;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "pending_serial_number" text;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "device_company" jsonb;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "activated_at" timestamp(3) with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE INDEX "device_users_user_id_idx" ON "device_users" ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "synchronizations_company_id_request_id_device_id_key" ON "synchronizations" ("company_id","request_id","device_id");--> statement-breakpoint
ALTER TABLE "device_commands" ADD CONSTRAINT "device_commands_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "device_users" ADD CONSTRAINT "device_users_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "device_users" ADD CONSTRAINT "device_users_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;