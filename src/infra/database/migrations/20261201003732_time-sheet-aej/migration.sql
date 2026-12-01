CREATE TABLE "signing_certificates" (
	"id" text PRIMARY KEY,
	"pfx" bytea NOT NULL,
	"password" text NOT NULL,
	"holder_name" text NOT NULL,
	"holder_document" text NOT NULL,
	"valid_from" timestamp(3) with time zone NOT NULL,
	"valid_until" timestamp(3) with time zone NOT NULL,
	"email" text NOT NULL,
	"company_id" text NOT NULL CONSTRAINT "signing_certificates_company_id_key" UNIQUE,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "devices_credentials" ADD COLUMN "serial_number" text;--> statement-breakpoint
ALTER TABLE "punch_records" ADD COLUMN "origin" text DEFAULT 'device' NOT NULL;--> statement-breakpoint
ALTER TABLE "punch_records" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "punch_records" ADD COLUMN "disregarded_at" timestamp(3) with time zone;--> statement-breakpoint
ALTER TABLE "punch_records" ADD COLUMN "disregard_reason" text;--> statement-breakpoint
ALTER TABLE "signing_certificates" ADD CONSTRAINT "signing_certificates_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE;