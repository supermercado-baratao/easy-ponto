-- The default types that count as an absence in the absenteeism (#223), by name, so a renamed one is left as is
UPDATE "justification_types"
SET "counts_as_absence" = true
WHERE lower("name") IN ('atestado médico', 'licença', 'ausência legal', 'benefício do inss');
