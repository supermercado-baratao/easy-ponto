ALTER TABLE "device_commands" ADD COLUMN "executed_by" text;--> statement-breakpoint
ALTER TABLE "synchronization_tokens" ADD COLUMN "last_used_at" timestamp(3) with time zone;