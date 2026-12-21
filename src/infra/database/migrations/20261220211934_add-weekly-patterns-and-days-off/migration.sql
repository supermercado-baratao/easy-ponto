ALTER TABLE "shift_assignments" ADD COLUMN "days_off" integer[] DEFAULT '{}'::integer[] NOT NULL;--> statement-breakpoint
ALTER TABLE "shift_patterns" ADD COLUMN "kind" text DEFAULT 'cycle' NOT NULL;