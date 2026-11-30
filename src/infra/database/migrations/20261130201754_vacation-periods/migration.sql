CREATE TABLE "vacation_periods" (
	"id" text PRIMARY KEY,
	"acquisition_start" date NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"user_id" text NOT NULL,
	"justification_id" text CONSTRAINT "vacation_periods_justification_id_key" UNIQUE,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vacation_sales" (
	"id" text PRIMARY KEY,
	"acquisition_start" date NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "vacation_sales_user_id_acquisition_start_key" UNIQUE("user_id","acquisition_start")
);
--> statement-breakpoint
CREATE INDEX "vacation_periods_user_id_idx" ON "vacation_periods" ("user_id");--> statement-breakpoint
ALTER TABLE "vacation_periods" ADD CONSTRAINT "vacation_periods_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "vacation_periods" ADD CONSTRAINT "vacation_periods_justification_id_fkey" FOREIGN KEY ("justification_id") REFERENCES "justifications"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "vacation_sales" ADD CONSTRAINT "vacation_sales_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;