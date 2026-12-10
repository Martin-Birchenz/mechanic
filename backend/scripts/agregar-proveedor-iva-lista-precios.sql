-- Agrega a la lista de precios el PROVEEDOR de cada línea y si su precio ya incluye IVA.
-- Se puede correr más de una vez. Ejecutar en Workbench con la base "mechanic" seleccionada.
-- Las líneas que ya estaban cargadas quedan con proveedor y IVA "sin definir" (NULL).

SET @tiene_proveedor := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lista_precios_proveedor' AND COLUMN_NAME = 'proveedor');
SET @sql := IF(@tiene_proveedor = 0,
  'ALTER TABLE lista_precios_proveedor ADD COLUMN proveedor_id INT NULL AFTER taller_id, ADD COLUMN proveedor VARCHAR(120) NULL AFTER proveedor_id, ADD COLUMN iva_incluido TINYINT(1) NULL AFTER precio_anterior',
  'SELECT 1');
PREPARE s1 FROM @sql; EXECUTE s1; DEALLOCATE PREPARE s1;

SET @tiene_indice := (SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lista_precios_proveedor' AND INDEX_NAME = 'uq_lista_proveedor_codigo');
SET @sql := IF(@tiene_indice = 0,
  'ALTER TABLE lista_precios_proveedor ADD UNIQUE KEY uq_lista_proveedor_codigo (taller_id, proveedor, marca, codigo)',
  'SELECT 1');
PREPARE s2 FROM @sql; EXECUTE s2; DEALLOCATE PREPARE s2;

SELECT COUNT(*) AS lineas, SUM(proveedor IS NULL) AS sin_proveedor FROM lista_precios_proveedor;
