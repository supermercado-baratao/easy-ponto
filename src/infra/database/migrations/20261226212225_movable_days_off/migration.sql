CREATE TABLE "rest_rule_excluded_users" (
	"id" text PRIMARY KEY,
	"rest_rule_id" text NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "rest_rule_excluded_users_rest_rule_id_user_id_key" UNIQUE("rest_rule_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "rest_rules" ADD COLUMN "kept_weekdays" integer[] DEFAULT '{}'::integer[] NOT NULL;--> statement-breakpoint
ALTER TABLE "rest_rules" ADD COLUMN "target_choice" text DEFAULT 'distance' NOT NULL;--> statement-breakpoint
CREATE INDEX "rest_rule_excluded_users_user_id_idx" ON "rest_rule_excluded_users" ("user_id");--> statement-breakpoint
ALTER TABLE "rest_rule_excluded_users" ADD CONSTRAINT "rest_rule_excluded_users_rest_rule_id_fkey" FOREIGN KEY ("rest_rule_id") REFERENCES "rest_rules"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "rest_rule_excluded_users" ADD CONSTRAINT "rest_rule_excluded_users_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;