ALTER TABLE "record_discards" DROP CONSTRAINT "record_discards_company_id_pis_device_id_key";--> statement-breakpoint
ALTER TABLE "device_commands" ADD COLUMN "cpf" text;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "identifier" text;--> statement-breakpoint
ALTER TABLE "punch_record_events" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "punch_records" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "record_discards" ADD COLUMN "cpf" text;--> statement-breakpoint
ALTER TABLE "punch_records" ALTER COLUMN "pis" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "pis" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "record_discards" ALTER COLUMN "pis" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "punch_record_events" ALTER COLUMN "pis" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "record_discards" ADD CONSTRAINT "record_discards_company_id_pis_cpf_device_id_key" UNIQUE NULLS NOT DISTINCT("company_id","pis","cpf","device_id");--> statement-breakpoint
CREATE INDEX "punch_record_events_company_id_user_id_idx" ON "punch_record_events" ("company_id","user_id");--> statement-breakpoint
CREATE INDEX "punch_records_company_id_user_id_idx" ON "punch_records" ("company_id","user_id");--> statement-breakpoint
ALTER TABLE "punch_record_events" ADD CONSTRAINT "punch_record_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "punch_records" ADD CONSTRAINT "punch_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;