-- The closings saved before #182 copied the termination into the employee's only balance of the period
UPDATE "hours_bank_balances" AS "balance"
SET "termination_end_date" = "termination"."end_date"
FROM "hours_bank_closings" AS "closing", "hours_bank_terminations" AS "termination"
WHERE "closing"."id" = "balance"."closing_id"
  AND "termination"."user_id" = "balance"."user_id"
  AND "termination"."end_date" BETWEEN "closing"."start_date" AND "closing"."end_date";
