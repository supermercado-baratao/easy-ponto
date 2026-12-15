-- The device and Portaria 671 mark a CPF with 2, not 0 (#270). The device's copy came from the device, so
-- only the companies typed in or saved by the form change
UPDATE "companies" SET "tipo_doc" = 2 WHERE "tipo_doc" = 0;
