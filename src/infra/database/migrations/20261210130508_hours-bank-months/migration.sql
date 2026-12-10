ALTER TABLE "hours_bank_balances" ADD COLUMN "months" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "hours_bank_terminations" ADD COLUMN "months" jsonb DEFAULT '[]' NOT NULL;