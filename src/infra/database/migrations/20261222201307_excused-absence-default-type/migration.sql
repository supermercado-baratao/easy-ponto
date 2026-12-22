-- The default type of #319 for the companies created before it, kept out where a type of the same name exists,
-- whatever the case
INSERT INTO "justification_types" ("id", "name", "description", "effect", "vacation_effect", "counts_as_absence", "requestable", "company_id", "updated_at")
SELECT gen_random_uuid()::text, 'Falta justificada', 'Falta ou atraso do funcionário sem amparo na lei, mas que a empresa aceita, sem desconto no banco de horas, como o falecimento de um parente distante ou um problema em casa. Escreva o motivo na observação da justificativa.', 'excuse', 'none', true, false, "companies"."id", now()
FROM "companies"
ON CONFLICT ("company_id", lower("name")) DO NOTHING;
--> statement-breakpoint
-- Only the descriptions still equal to the earlier default text, so a description edited by the company is kept (#103)
UPDATE "justification_types"
SET "description" = "defaults"."description", "updated_at" = now()
FROM (
	VALUES
		('Abono', 'Ausência perdoada pela empresa, sem desconto no banco de horas, quando a lei não garante o direito. Por exemplo, o falecimento de um parente distante ou uma liberação mais cedo. Escreva o motivo na observação da justificativa.', 'Tempo que a empresa libera por decisão dela, sem desconto no banco de horas, como uma saída mais cedo ou a emenda de um feriado. Para uma falta do funcionário que a empresa aceita, use o tipo Falta justificada. Escreva o motivo na observação da justificativa.'),
		('Ausência legal', 'Faltas permitidas por lei sem desconto (art. 473 da CLT), como casamento, falecimento de cônjuge, pais, avós, filhos, netos, irmãos ou dependente, doação de sangue, comparecimento à Justiça, até 2 dias para acompanhar consultas e exames da esposa ou companheira grávida, 1 dia por ano para acompanhar filho de até 6 anos em consulta médica, até 3 dias a cada 12 meses para exames preventivos de câncer, até 2 dias para o alistamento eleitoral, o tempo das exigências do serviço militar, os dias de prova do vestibular e o tempo da representação sindical em reunião oficial de organismo internacional. O mesário e quem serve à Justiça Eleitoral têm 2 dias de folga para cada dia de convocação (art. 98 da Lei 9.504/1997). Use com o comprovante. Ausências fora desses casos são abono.', 'Faltas permitidas por lei sem desconto (art. 473 da CLT), como casamento, falecimento de cônjuge, pais, avós, filhos, netos, irmãos ou dependente, doação de sangue, comparecimento à Justiça, até 2 dias para acompanhar consultas e exames da esposa ou companheira grávida, 1 dia por ano para acompanhar filho de até 6 anos em consulta médica, até 3 dias a cada 12 meses para exames preventivos de câncer, até 2 dias para o alistamento eleitoral, o tempo das exigências do serviço militar, os dias de prova do vestibular e o tempo da representação sindical em reunião oficial de organismo internacional. O mesário e quem serve à Justiça Eleitoral têm 2 dias de folga para cada dia de convocação (art. 98 da Lei 9.504/1997). Use com o comprovante. Fora desses casos, se a empresa aceitar a ausência, use o tipo Falta justificada.')
) AS "defaults" ("name", "previous_description", "description")
WHERE lower("justification_types"."name") = lower("defaults"."name")
	AND "justification_types"."description" = "defaults"."previous_description";
