ALTER TABLE "users" ADD COLUMN "contract_type" text DEFAULT 'full-time' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "untracked_reason" text;