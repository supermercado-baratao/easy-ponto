UPDATE "punch_records" SET "user_id" = "users"."id" FROM "users" WHERE "users"."companyId" = "punch_records"."company_id" AND "users"."pis" = "punch_records"."pis" AND "punch_records"."user_id" IS NULL;
--> statement-breakpoint
UPDATE "punch_record_events" SET "user_id" = "users"."id" FROM "users" WHERE "users"."companyId" = "punch_record_events"."company_id" AND "users"."pis" = "punch_record_events"."pis" AND "punch_record_events"."user_id" IS NULL;
