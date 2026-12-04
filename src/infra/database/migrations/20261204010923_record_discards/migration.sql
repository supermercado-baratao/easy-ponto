CREATE TABLE "record_discards" (
	"id" text PRIMARY KEY,
	"pis" text NOT NULL,
	"until_nsr" integer,
	"company_id" text NOT NULL,
	"discarded_by_id" text,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "record_discards_company_id_pis_key" UNIQUE("company_id","pis")
);
--> statement-breakpoint
ALTER TABLE "record_discards" ADD CONSTRAINT "record_discards_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "record_discards" ADD CONSTRAINT "record_discards_discarded_by_id_fkey" FOREIGN KEY ("discarded_by_id") REFERENCES "auth_users"("id") ON DELETE SET NULL;