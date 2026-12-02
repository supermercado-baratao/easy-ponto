-- The holidays of the 12x36 are covered by its pay by default (#160), so the patterns saved before the
-- option get it turned on
UPDATE "shift_patterns" SET "compensated_holidays" = true WHERE "monthly_compensation";
