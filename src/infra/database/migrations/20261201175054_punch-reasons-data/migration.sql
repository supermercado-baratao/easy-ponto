-- The default reasons of src/models/punch-reason/utils.ts for the companies created before them (#67)
INSERT INTO "punch_reasons" ("id", "name", "description", "inclusion", "disregard", "company_id", "updated_at")
SELECT gen_random_uuid()::text, "reasons"."name", "reasons"."description", "reasons"."inclusion", "reasons"."disregard", "companies"."id", now()
FROM "companies"
CROSS JOIN (
	VALUES
		('Esquecimento', 'O funcionário trabalhou, mas esqueceu de registrar a batida no relógio.', true, false),
		('Batida não reconhecida', 'O relógio não reconheceu a digital, o rosto ou o crachá do funcionário, e a batida não foi registrada.', true, false),
		('Relógio com defeito', 'O relógio de ponto não funcionou ou registrou a batida errada. Use para incluir a batida que faltou e para desconsiderar a registrada errada.', true, true),
		('Falta de energia', 'O local de trabalho ficou sem energia, e o relógio não registrou as batidas.', true, false),
		('Falta de papel no relógio', 'O relógio ficou sem papel para o comprovante e não aceitou as batidas.', true, false),
		('Trabalho externo', 'O funcionário trabalhou fora da empresa, como numa entrega, no banco ou num curso, sem acesso ao relógio.', true, false),
		('Batida duplicada', 'O funcionário registrou a mesma batida mais de uma vez em poucos minutos.', false, true),
		('Batida por engano', 'A batida foi registrada sem que o funcionário começasse ou terminasse a jornada ou o intervalo, como ao testar o relógio.', false, true),
		('Horário corrigido', 'A batida foi registrada num horário diferente do real. Desconsidere a registrada e inclua a do horário correto.', true, true)
) AS "reasons" ("name", "description", "inclusion", "disregard")
ON CONFLICT ("company_id", lower("name")) DO NOTHING;
