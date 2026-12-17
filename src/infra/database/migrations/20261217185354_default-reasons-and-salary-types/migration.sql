-- The default reasons and types of #290 for the companies created before them, kept out where a reason or a
-- type of the same name exists, whatever the case
INSERT INTO "punch_reasons" ("id", "name", "description", "inclusion", "disregard", "company_id", "updated_at")
SELECT gen_random_uuid()::text, "reasons"."name", "reasons"."description", "reasons"."inclusion", "reasons"."disregard", "companies"."id", now()
FROM "companies"
CROSS JOIN (
	VALUES
		('Identificação errada', 'O relógio confundiu a digital, o rosto ou o crachá e registrou a batida em outro funcionário. Desconsidere a batida no funcionário errado e inclua no certo.', true, true),
		('Batida fora do trabalho', 'O funcionário bateu o ponto sem estar trabalhando: depois de encerrar a jornada, numa folga, nas férias ou num afastamento, como ao vir fazer compras.', false, true),
		('Funcionário sem cadastro no relógio', 'O funcionário ainda não estava cadastrado no relógio, ou foi removido dele, e não conseguiu bater o ponto.', true, false)
) AS "reasons" ("name", "description", "inclusion", "disregard")
ON CONFLICT ("company_id", lower("name")) DO NOTHING;
--> statement-breakpoint
-- The requestable flag stays off: the company decides what its employees may ask for
INSERT INTO "justification_types" ("id", "name", "description", "effect", "counts_as_absence", "company_id", "updated_at")
SELECT gen_random_uuid()::text, "types"."name", "types"."description", "types"."effect", "types"."counts_as_absence", "companies"."id", now()
FROM "companies"
CROSS JOIN (
	VALUES
		('Declaração de comparecimento', 'Consulta, exame ou acompanhamento de familiar comprovados por uma declaração que só informa o horário em que o funcionário esteve lá. Fora dos casos do art. 473 da CLT, a lei não garante o abono, então a empresa decide se abona ou desconta.', 'excuse', true),
		('Suspensão disciplinar', 'Dias em que o funcionário foi suspenso como punição, sem salário, por até 30 dias seguidos (art. 474 da CLT). Não desconta do banco de horas: o tempo é descontado do salário.', 'salary', false),
		('Licença não remunerada', 'Afastamento pedido pelo funcionário e aceito pela empresa, sem salário. Não desconta do banco de horas: o tempo é descontado do salário.', 'salary', false)
) AS "types" ("name", "description", "effect", "counts_as_absence")
ON CONFLICT ("company_id", lower("name")) DO NOTHING;
--> statement-breakpoint
-- Only the descriptions still equal to the earlier default text, so a description edited by the company is kept (#103)
UPDATE "justification_types"
SET "description" = "defaults"."description", "updated_at" = now()
FROM (
	VALUES
		('Atestado médico', 'Ausência por doença, comprovada por atestado médico ou odontológico que afasta o funcionário do trabalho, por dias ou horas. Não desconta do banco de horas. A declaração de comparecimento, que só informa o horário em que ele esteve na consulta, não é atestado.', 'Ausência por doença, comprovada por atestado médico ou odontológico que afasta o funcionário do trabalho, por dias ou horas. Não desconta do banco de horas. A declaração de comparecimento, que só informa o horário em que ele esteve na consulta, não é atestado: use o tipo Declaração de comparecimento.'),
		('Ausência legal', 'Faltas permitidas por lei sem desconto (art. 473 da CLT), como casamento, falecimento de cônjuge, pais, avós, filhos, netos, irmãos ou dependente, doação de sangue, comparecimento à Justiça, até 2 dias para acompanhar consultas e exames da esposa ou companheira grávida, 1 dia por ano para acompanhar filho de até 6 anos em consulta médica e até 3 dias a cada 12 meses para exames preventivos de câncer. Use com o comprovante. Ausências fora desses casos são abono.', 'Faltas permitidas por lei sem desconto (art. 473 da CLT), como casamento, falecimento de cônjuge, pais, avós, filhos, netos, irmãos ou dependente, doação de sangue, comparecimento à Justiça, até 2 dias para acompanhar consultas e exames da esposa ou companheira grávida, 1 dia por ano para acompanhar filho de até 6 anos em consulta médica, até 3 dias a cada 12 meses para exames preventivos de câncer, até 2 dias para o alistamento eleitoral, o tempo das exigências do serviço militar, os dias de prova do vestibular e o tempo da representação sindical em reunião oficial de organismo internacional. O mesário e quem serve à Justiça Eleitoral têm 2 dias de folga para cada dia de convocação (art. 98 da Lei 9.504/1997). Use com o comprovante. Ausências fora desses casos são abono.')
) AS "defaults" ("name", "previous_description", "description")
WHERE lower("justification_types"."name") = lower("defaults"."name")
	AND "justification_types"."description" = "defaults"."previous_description";
