-- Datos que se guardan al emitir una factura para poder armar su PDF oficial (con QR) cuando se quiera.
-- Ejecutar una sola vez en Workbench con la base "mechanic" seleccionada. Se puede repetir sin problema.
-- Si no lo corrés, igual se puede facturar; solo que el PDF no tendrá estos datos.

SET @s = (SELECT IF(COUNT(*)=0, 'ALTER TABLE comprobantes_arca ADD COLUMN fecha_emision DATE NULL', 'SELECT 1') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='comprobantes_arca' AND COLUMN_NAME='fecha_emision');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'ALTER TABLE comprobantes_arca ADD COLUMN receptor_nombre VARCHAR(150) NULL', 'SELECT 1') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='comprobantes_arca' AND COLUMN_NAME='receptor_nombre');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'ALTER TABLE comprobantes_arca ADD COLUMN receptor_domicilio VARCHAR(200) NULL', 'SELECT 1') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='comprobantes_arca' AND COLUMN_NAME='receptor_domicilio');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'ALTER TABLE comprobantes_arca ADD COLUMN receptor_cond_iva INT NULL', 'SELECT 1') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='comprobantes_arca' AND COLUMN_NAME='receptor_cond_iva');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @s = (SELECT IF(COUNT(*)=0, 'ALTER TABLE comprobantes_arca ADD COLUMN detalle JSON NULL', 'SELECT 1') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='comprobantes_arca' AND COLUMN_NAME='detalle');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
