-- The default type of the INSS benefit for the companies created before it, whose "Licença" covered it (#165)
INSERT INTO "justification_types" ("id", "name", "description", "effect", "vacation_effect", "company_id", "updated_at")
SELECT gen_random_uuid()::text, 'Benefício do INSS', 'Afastamento com auxílio do INSS por doença ou acidente de trabalho, a partir do dia em que o INSS paga. Os primeiros 15 dias, pagos pela empresa, são atestado médico. Não desconta do banco de horas. Mais de 180 dias no período aquisitivo, mesmo descontínuos, fazem o funcionário perder as férias dele (art. 133 da CLT).', 'excuse', 'inss-benefit', "companies"."id", now()
FROM "companies"
ON CONFLICT ("company_id", lower("name")) DO NOTHING;
--> statement-breakpoint
-- Only the description still equal to the earlier default text, so one edited by the company is kept (#103)
UPDATE "justification_types"
SET "description" = 'Afastamentos longos previstos em lei, como licença-maternidade ou licença-paternidade. Não desconta do banco de horas. O afastamento com auxílio do INSS por doença ou acidente de trabalho é benefício do INSS.', "updated_at" = now()
WHERE lower("name") = lower('Licença')
	AND "description" = 'Afastamentos longos previstos em lei, como licença-maternidade, licença-paternidade ou afastamento pelo INSS. Não desconta do banco de horas.';
