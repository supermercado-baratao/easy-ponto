CREATE TABLE "punch_record_events" (
	"id" text PRIMARY KEY,
	"punch_record_id" text NOT NULL,
	"action" text NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"datetime" timestamp(3) with time zone,
	"previous_datetime" timestamp(3) with time zone,
	"reason" text,
	"previous_reason" text,
	"actor_id" text,
	"actor_name" text NOT NULL,
	"pis" text NOT NULL,
	"company_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "punch_record_events_company_id_pis_idx" ON "punch_record_events" ("company_id","pis");--> statement-breakpoint
CREATE INDEX "punch_record_events_punch_record_id_idx" ON "punch_record_events" ("punch_record_id");--> statement-breakpoint
ALTER TABLE "punch_record_events" ADD CONSTRAINT "punch_record_events_company_id_pis_fkey" FOREIGN KEY ("company_id","pis") REFERENCES "users"("companyId","pis") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "punch_record_events" ADD CONSTRAINT "punch_record_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "auth_users"("id") ON DELETE SET NULL;