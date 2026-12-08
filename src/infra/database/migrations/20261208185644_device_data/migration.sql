-- Each company gets its current device with the serial number and the marker of its credentials, and the
-- punches of the AFD, the runs and the discards saved so far belong to it (#208)
INSERT INTO "devices" ("id", "model", "serial_number", "last_nsr", "last_record_hash", "company_id", "updated_at")
SELECT gen_random_uuid()::text, "devices_credentials"."model", "devices_credentials"."serial_number",
  "devices_credentials"."last_nsr", "devices_credentials"."last_record_hash", "companies"."id", now()
FROM "companies"
JOIN "devices_credentials" ON "devices_credentials"."id" = "companies"."device_credentials_id";
--> statement-breakpoint
UPDATE "devices_credentials" SET "device_id" = "devices"."id"
FROM "companies", "devices"
WHERE "companies"."device_credentials_id" = "devices_credentials"."id"
  AND "devices"."company_id" = "companies"."id";
--> statement-breakpoint
-- A company with punches of the AFD and no credentials still gets the device they came from
INSERT INTO "devices" ("id", "model", "company_id", "updated_at")
SELECT gen_random_uuid()::text, 'control-id-idclass', "companies"."id", now()
FROM "companies"
WHERE NOT EXISTS (SELECT 1 FROM "devices" WHERE "devices"."company_id" = "companies"."id")
  AND EXISTS (
    SELECT 1 FROM "punch_records"
    WHERE "punch_records"."company_id" = "companies"."id" AND "punch_records"."nsr" IS NOT NULL
  );
--> statement-breakpoint
UPDATE "punch_records" SET "device_id" = "devices"."id"
FROM "devices"
WHERE "devices"."company_id" = "punch_records"."company_id" AND "punch_records"."nsr" IS NOT NULL;
--> statement-breakpoint
UPDATE "synchronizations" SET "device_id" = "devices"."id"
FROM "devices"
WHERE "devices"."company_id" = "synchronizations"."company_id";
--> statement-breakpoint
UPDATE "record_discards" SET "device_id" = "devices"."id"
FROM "devices"
WHERE "devices"."company_id" = "record_discards"."company_id" AND "record_discards"."until_nsr" IS NOT NULL;
