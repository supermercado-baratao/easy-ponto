CREATE TABLE "punch_reason_mappings" (
	"id" text PRIMARY KEY,
	"format" text NOT NULL,
	"treatment" text NOT NULL,
	"motive" text NOT NULL,
	"company_id" text NOT NULL,
	"reason_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "punch_reason_mappings_company_id_format_treatment_motive_key" UNIQUE("company_id","format","treatment","motive")
);
--> statement-breakpoint
CREATE TABLE "punch_reasons" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"description" text,
	"inclusion" boolean NOT NULL,
	"disregard" boolean NOT NULL,
	"company_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "punch_reason_mappings_reason_id_idx" ON "punch_reason_mappings" ("reason_id");--> statement-breakpoint
CREATE UNIQUE INDEX "punch_reasons_company_id_name_key" ON "punch_reasons" ("company_id",lower("name"));--> statement-breakpoint
ALTER TABLE "punch_reason_mappings" ADD CONSTRAINT "punch_reason_mappings_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "punch_reason_mappings" ADD CONSTRAINT "punch_reason_mappings_reason_id_fkey" FOREIGN KEY ("reason_id") REFERENCES "punch_reasons"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "punch_reasons" ADD CONSTRAINT "punch_reasons_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE;