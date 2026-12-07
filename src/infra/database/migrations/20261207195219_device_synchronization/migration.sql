CREATE TABLE "synchronization_tokens" (
	"id" text PRIMARY KEY,
	"token_hash" text NOT NULL CONSTRAINT "synchronization_tokens_token_hash_key" UNIQUE,
	"company_id" text NOT NULL CONSTRAINT "synchronization_tokens_company_id_key" UNIQUE,
	"created_by_id" text,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "synchronizations" (
	"id" text PRIMARY KEY,
	"origin" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"finished_at" timestamp(3) with time zone,
	"first_nsr" integer,
	"last_nsr" integer,
	"saved_records" integer DEFAULT 0 NOT NULL,
	"error_message" text,
	"error_action" text,
	"company_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "devices_credentials" ADD COLUMN "sync_start_date" date;--> statement-breakpoint
ALTER TABLE "devices_credentials" ADD COLUMN "last_nsr" integer;--> statement-breakpoint
ALTER TABLE "devices_credentials" ADD COLUMN "last_record_hash" text;--> statement-breakpoint
ALTER TABLE "devices_credentials" ADD COLUMN "device_company" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "synchronizations_company_id_running_key" ON "synchronizations" ("company_id") WHERE "status" = 'running';--> statement-breakpoint
CREATE INDEX "synchronizations_company_id_created_at_idx" ON "synchronizations" ("company_id","created_at");--> statement-breakpoint
ALTER TABLE "synchronization_tokens" ADD CONSTRAINT "synchronization_tokens_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "synchronization_tokens" ADD CONSTRAINT "synchronization_tokens_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "auth_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "synchronizations" ADD CONSTRAINT "synchronizations_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE;