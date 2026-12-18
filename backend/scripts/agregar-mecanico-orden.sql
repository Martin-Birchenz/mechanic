-- Mecánico asignado a cada orden de trabajo (para calcular comisiones). Se puede correr más de una vez.
SET @existe := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ordenes_trabajo' AND COLUMN_NAME = 'empleado_id'
);
SET @sql := IF(@existe = 0,
  'ALTER TABLE ordenes_trabajo ADD COLUMN empleado_id INT NULL, ADD INDEX idx_ot_empleado (empleado_id)',
  'SELECT ''La columna empleado_id ya existe'' AS aviso');
PREPARE paso FROM @sql;
EXECUTE paso;
DEALLOCATE PREPARE paso;
