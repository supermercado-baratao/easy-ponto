-- The closings saved before the overtime destination sent every overtime hour to the bank 1 by 1 and had no
-- deadline, so their positive balance is a single lot dated on the last day of the closing
UPDATE "hours_bank_balances" AS "balance"
SET
  "banked" = (
    SELECT COALESCE(SUM(("item" ->> 'minutes')::integer), 0)
    FROM jsonb_array_elements("balance"."overtime") AS "item"
  ),
  "lots" = CASE
    WHEN "balance"."balance" > 0 THEN jsonb_build_array(
      jsonb_build_object(
        'date', "closing"."end_date",
        'percentage', 0,
        'ratio', 1,
        'minutes', "balance"."balance"
      )
    )
    ELSE '[]'::jsonb
  END
FROM "hours_bank_closings" AS "closing"
WHERE "closing"."id" = "balance"."closing_id";
