-- A plan with only a month has no dates for the rules of CLT art. 134, so only the registered ones become
-- periods, in the acquisition period whose concession period holds the start of the vacation (#141)
INSERT INTO "vacation_periods" ("id", "acquisition_start", "start_date", "end_date", "user_id", "justification_id", "updated_at")
SELECT
  "vacation_plans"."id",
  ("admission"."date" + make_interval(years => greatest(0, extract(year FROM age("justifications"."start_date", "admission"."date"))::int - 1)))::date,
  "justifications"."start_date",
  "justifications"."end_date",
  "vacation_plans"."user_id",
  "vacation_plans"."justification_id",
  now()
FROM "vacation_plans"
JOIN "justifications" ON "justifications"."id" = "vacation_plans"."justification_id"
JOIN "users" ON "users"."id" = "vacation_plans"."user_id"
CROSS JOIN LATERAL (SELECT ("users"."admission_date" AT TIME ZONE 'UTC')::date AS "date") AS "admission"
WHERE "users"."admission_date" IS NOT NULL;
