CREATE TABLE "devices" (
	"id" text PRIMARY KEY,
	"model" text NOT NULL,
	"serial_number" text,
	"last_nsr" integer,
	"last_record_hash" text,
	"replaced_at" timestamp(3) with time zone,
	"company_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "devices_company_id_serial_number_key" UNIQUE("company_id","serial_number")
);
--> statement-breakpoint
ALTER TABLE "punch_records" DROP CONSTRAINT "punch_records_company_id_nsr_key";--> statement-breakpoint
ALTER TABLE "record_discards" DROP CONSTRAINT "record_discards_company_id_pis_key";--> statement-breakpoint
ALTER TABLE "devices_credentials" ADD COLUMN "device_id" text;--> statement-breakpoint
ALTER TABLE "devices_credentials" ADD COLUMN "pending_serial_number" text;--> statement-breakpoint
ALTER TABLE "punch_records" ADD COLUMN "device_id" text;--> statement-breakpoint
ALTER TABLE "record_discards" ADD COLUMN "device_id" text;--> statement-breakpoint
ALTER TABLE "synchronizations" ADD COLUMN "device_id" text;--> statement-breakpoint
ALTER TABLE "devices_credentials" ADD CONSTRAINT "devices_credentials_device_id_key" UNIQUE("device_id");--> statement-breakpoint
ALTER TABLE "punch_records" ADD CONSTRAINT "punch_records_device_id_nsr_key" UNIQUE("device_id","nsr");--> statement-breakpoint
ALTER TABLE "record_discards" ADD CONSTRAINT "record_discards_company_id_pis_device_id_key" UNIQUE NULLS NOT DISTINCT("company_id","pis","device_id");--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "devices_credentials" ADD CONSTRAINT "devices_credentials_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "punch_records" ADD CONSTRAINT "punch_records_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id");--> statement-breakpoint
ALTER TABLE "record_discards" ADD CONSTRAINT "record_discards_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "synchronizations" ADD CONSTRAINT "synchronizations_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE SET NULL;