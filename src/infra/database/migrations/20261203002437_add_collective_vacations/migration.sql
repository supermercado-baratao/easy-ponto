CREATE TABLE "collective_vacation_users" (
	"id" text PRIMARY KEY,
	"restarts" boolean NOT NULL,
	"collective_vacation_id" text NOT NULL,
	"user_id" text NOT NULL,
	"leave_justification_id" text,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "collective_vacation_users_collective_vacation_id_user_id_key" UNIQUE("collective_vacation_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "collective_vacations" (
	"id" text PRIMARY KEY,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"vacation_type_id" text,
	"leave_type_id" text,
	"group_id" text,
	"company_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "vacation_periods" ADD COLUMN "collective_vacation_id" text;--> statement-breakpoint
CREATE INDEX "collective_vacation_users_user_id_idx" ON "collective_vacation_users" ("user_id");--> statement-breakpoint
CREATE INDEX "collective_vacations_company_id_idx" ON "collective_vacations" ("company_id");--> statement-breakpoint
CREATE INDEX "vacation_periods_collective_vacation_id_idx" ON "vacation_periods" ("collective_vacation_id");--> statement-breakpoint
ALTER TABLE "collective_vacation_users" ADD CONSTRAINT "collective_vacation_users_collective_vacation_id_fkey" FOREIGN KEY ("collective_vacation_id") REFERENCES "collective_vacations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "collective_vacation_users" ADD CONSTRAINT "collective_vacation_users_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "collective_vacation_users" ADD CONSTRAINT "collective_vacation_users_leave_justification_id_fkey" FOREIGN KEY ("leave_justification_id") REFERENCES "justifications"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "collective_vacations" ADD CONSTRAINT "collective_vacations_vacation_type_id_fkey" FOREIGN KEY ("vacation_type_id") REFERENCES "justification_types"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "collective_vacations" ADD CONSTRAINT "collective_vacations_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "justification_types"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "collective_vacations" ADD CONSTRAINT "collective_vacations_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "user_groups"("id");--> statement-breakpoint
ALTER TABLE "collective_vacations" ADD CONSTRAINT "collective_vacations_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "vacation_periods" ADD CONSTRAINT "vacation_periods_collective_vacation_id_fkey" FOREIGN KEY ("collective_vacation_id") REFERENCES "collective_vacations"("id") ON DELETE CASCADE;