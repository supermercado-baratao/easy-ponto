-- The legal basis of the hours bank (CLT, art. 59) for the versions saved before it (#157). The versions
-- without a deadline go to a collective agreement of 12 months, and the others to a collective one too,
-- the only basis that accepts any deadline saved, so the company reviews it. A version that sends
-- nothing to the bank has neither
UPDATE "journey_regime_versions"
SET
	"bank_basis" = 'collective',
	"bank_deadline_mode" = CASE WHEN "bank_deadline_mode" = 'none' THEN 'months' ELSE "bank_deadline_mode" END,
	"bank_deadline_months" = CASE WHEN "bank_deadline_mode" = 'none' THEN 12 ELSE "bank_deadline_months" END
WHERE "overtime_destination" <> 'pay'
	OR "absence_treatment" = 'bank'
	OR ("absence_treatment" = 'rest' AND "absence_fallback" = 'bank')
	OR "holiday_treatment" = 'rest';
--> statement-breakpoint
UPDATE "journey_regime_versions"
SET "bank_basis" = NULL, "bank_deadline_mode" = NULL, "bank_deadline_months" = NULL
WHERE "bank_basis" IS NULL;
