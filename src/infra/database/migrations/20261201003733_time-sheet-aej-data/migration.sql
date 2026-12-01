-- Every punch without an NSR came from the Secullum report, the only import before the origins (#143)
UPDATE "punch_records"
SET "origin" = 'included', "reason" = 'Importada do relatório do Secullum'
WHERE "nsr" IS NULL;
