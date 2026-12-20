-- The patterns that already behave as weekly ones (every version in whole weeks and every link starting on
-- the cycle day of its weekday, as the report import creates them) become weekly, with the same days (#299)
UPDATE "shift_patterns" AS "pattern"
SET "kind" = 'weekly'
WHERE EXISTS (
    SELECT 1 FROM "shift_assignments" WHERE "shift_pattern_id" = "pattern"."id"
  )
  AND NOT EXISTS (
    SELECT 1 FROM "shift_pattern_versions"
    WHERE "shift_pattern_id" = "pattern"."id" AND "cycle_length" % 7 <> 0
  )
  AND NOT EXISTS (
    SELECT 1 FROM "shift_assignments"
    WHERE "shift_pattern_id" = "pattern"."id"
      AND ("cycle_start_day" - 1) % 7 <> EXTRACT(ISODOW FROM "start_date") - 1
  );
