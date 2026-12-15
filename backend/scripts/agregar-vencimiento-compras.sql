-- Agrega la fecha de vencimiento (opcional) a las compras a cuenta corriente de proveedores.
-- Es seguro correrlo más de una vez: si la columna ya existe, no hace nada.
-- Se puede correr ANTES o DESPUÉS de desplegar: mientras no exista la columna, las compras se guardan igual (sin vencimiento).

SET @existe := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'compras_proveedor' AND COLUMN_NAME = 'fecha_vencimiento'
);
SET @sql := IF(@existe = 0,
  'ALTER TABLE compras_proveedor ADD COLUMN fecha_vencimiento DATE NULL',
  'SELECT ''La columna fecha_vencimiento ya existe'' AS aviso');
PREPARE paso FROM @sql;
EXECUTE paso;
DEALLOCATE PREPARE paso;
