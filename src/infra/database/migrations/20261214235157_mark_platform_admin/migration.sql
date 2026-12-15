-- The account that did the initial setup is the owner of the first company, and becomes the first
-- platform admin (#255)
UPDATE "auth_users"
SET "is_platform_admin" = true
WHERE "id" = (
  SELECT "members"."auth_user_id"
  FROM "members"
  JOIN "companies" ON "companies"."id" = "members"."company_id"
  WHERE "members"."role" = 'owner'
  ORDER BY "companies"."created_at"
  LIMIT 1
);
