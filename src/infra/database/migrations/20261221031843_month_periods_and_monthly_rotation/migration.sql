CREATE TABLE "shift_assignment_stages" (
	"id" text PRIMARY KEY,
	"month" date NOT NULL,
	"stage" integer NOT NULL,
	"assignment_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "shift_assignment_stages_assignment_id_month_key" UNIQUE("assignment_id","month")
);
--> statement-breakpoint
CREATE TABLE "shift_pattern_period_months" (
	"id" text PRIMARY KEY,
	"month" date NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"period_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "shift_pattern_period_months_period_id_month_key" UNIQUE("period_id","month")
);
--> statement-breakpoint
CREATE TABLE "shift_pattern_periods" (
	"id" text PRIMARY KEY,
	"position" integer NOT NULL,
	"start_day" integer NOT NULL,
	"end_day" integer NOT NULL,
	"version_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "shift_pattern_periods_version_id_position_key" UNIQUE("version_id","position")
);
--> statement-breakpoint
CREATE TABLE "shift_pattern_variant_days" (
	"id" text PRIMARY KEY,
	"period" integer,
	"stage" integer,
	"cycle_day" integer NOT NULL,
	"entry_1" integer,
	"exit_1" integer,
	"entry_2" integer,
	"exit_2" integer,
	"entry_3" integer,
	"exit_3" integer,
	"normal_minutes" integer,
	"version_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "shift_pattern_variant_days_version_id_period_stage_cycle_day_key" UNIQUE NULLS NOT DISTINCT("version_id","period","stage","cycle_day")
);
--> statement-breakpoint
ALTER TABLE "shift_assignments" ADD COLUMN "rotation_stage" integer;--> statement-breakpoint
ALTER TABLE "shift_pattern_version_days" ADD COLUMN "normal_minutes" integer;--> statement-breakpoint
ALTER TABLE "shift_pattern_versions" ADD COLUMN "rotation_stages" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "shift_assignment_stages_assignment_id_idx" ON "shift_assignment_stages" ("assignment_id");--> statement-breakpoint
CREATE INDEX "shift_pattern_period_months_period_id_idx" ON "shift_pattern_period_months" ("period_id");--> statement-breakpoint
CREATE INDEX "shift_pattern_periods_version_id_idx" ON "shift_pattern_periods" ("version_id");--> statement-breakpoint
CREATE INDEX "shift_pattern_variant_days_version_id_idx" ON "shift_pattern_variant_days" ("version_id");--> statement-breakpoint
ALTER TABLE "shift_assignment_stages" ADD CONSTRAINT "shift_assignment_stages_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "shift_assignments"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "shift_pattern_period_months" ADD CONSTRAINT "shift_pattern_period_months_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "shift_pattern_periods"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "shift_pattern_periods" ADD CONSTRAINT "shift_pattern_periods_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "shift_pattern_versions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "shift_pattern_variant_days" ADD CONSTRAINT "shift_pattern_variant_days_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "shift_pattern_versions"("id") ON DELETE CASCADE;