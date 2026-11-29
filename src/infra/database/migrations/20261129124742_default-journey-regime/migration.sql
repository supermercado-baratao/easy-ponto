-- The versions of DEFAULT_JOURNEY_REGIME_VERSIONS (src/models/journey-regime/utils.ts) for the companies created before the regime (#134)
INSERT INTO "journey_regime_versions" ("id", "start_date", "daily_limit", "weekly_limit", "weekly_limit_mode", "weekly_rests", "sunday_rest_interval", "women_sunday_rest_interval", "company_id", "updated_at")
SELECT gen_random_uuid()::text, "version"."start_date"::date, 480, "version"."weekly_limit", 'week', "version"."weekly_rests", 3, 2, "companies"."id", now()
FROM "companies"
CROSS JOIN (
  VALUES ('1988-10-05', 2640, 1), ('2026-12-16', 2520, 2), ('2027-12-16', 2400, 2)
) AS "version" ("start_date", "weekly_limit", "weekly_rests")
ON CONFLICT ("company_id", "start_date") DO NOTHING;
