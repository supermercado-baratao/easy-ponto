ALTER TABLE "synchronizations" ADD COLUMN "request_id" text;--> statement-breakpoint
ALTER TABLE "synchronizations" ADD COLUMN "period_start" date;--> statement-breakpoint
ALTER TABLE "synchronizations" ADD COLUMN "period_end" date;--> statement-breakpoint
CREATE UNIQUE INDEX "synchronizations_company_id_request_id_key" ON "synchronizations" ("company_id","request_id");