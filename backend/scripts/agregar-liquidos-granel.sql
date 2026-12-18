-- Líquidos a granel (aceite, refrigerante, líquido de frenos...): stock en litros con decimales.
-- Se puede correr más de una vez: lo que ya está hecho se saltea. No borra ni cambia datos:
-- los números enteros que ya hay (ej. 12) quedan igual (12,000).

DROP PROCEDURE IF EXISTS gc_liquidos_granel;
DELIMITER $$
CREATE PROCEDURE gc_liquidos_granel()
BEGIN
  DECLARE hecho INT DEFAULT 0;
  DECLARE fin INT DEFAULT 0;
  DECLARE t VARCHAR(64);
  DECLARE c VARCHAR(64);
  DECLARE cur CURSOR FOR
    SELECT 'repuestos_stock', 'stock_actual' UNION ALL SELECT 'repuestos_stock', 'stock_minimo'
    UNION ALL SELECT 'ot_repuestos', 'cantidad' UNION ALL SELECT 'presupuesto_items', 'cantidad'
    UNION ALL SELECT 'ventas_mostrador', 'cantidad' UNION ALL SELECT 'compras_proveedor', 'cantidad'
    UNION ALL SELECT 'paquete_servicio_items', 'cantidad';
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET fin = 1;

  -- Unidad (u = unidades, L = litros) y capacidad del envase (ej. tambor de 205 L).
  IF (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'repuestos_stock' AND COLUMN_NAME = 'unidad') = 0 THEN
    ALTER TABLE repuestos_stock ADD COLUMN unidad VARCHAR(10) NOT NULL DEFAULT 'u';
  END IF;
  IF (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'repuestos_stock' AND COLUMN_NAME = 'capacidad_envase') = 0 THEN
    ALTER TABLE repuestos_stock ADD COLUMN capacidad_envase DECIMAL(10,2) NULL;
  END IF;

  -- Cantidades con hasta 3 decimales (solo si hoy son enteras o tienen menos decimales).
  OPEN cur;
  lazo: LOOP
    FETCH cur INTO t, c;
    IF fin = 1 THEN LEAVE lazo; END IF;
    SET hecho = (SELECT COUNT(*) FROM information_schema.COLUMNS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = t AND COLUMN_NAME = c
                    AND (DATA_TYPE IN ('int','smallint','mediumint','bigint','tinyint')
                         OR (DATA_TYPE = 'decimal' AND NUMERIC_SCALE < 3)));
    IF hecho > 0 THEN
      SET @nulo = (SELECT IF(IS_NULLABLE = 'YES', 'NULL', 'NOT NULL') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = t AND COLUMN_NAME = c);
      SET @def = (SELECT IF(COLUMN_DEFAULT IS NULL, IF(IS_NULLABLE = 'YES', 'DEFAULT NULL', ''), CONCAT('DEFAULT ', COLUMN_DEFAULT)) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = t AND COLUMN_NAME = c);
      SET @sql = CONCAT('ALTER TABLE `', t, '` MODIFY COLUMN `', c, '` DECIMAL(12,3) ', @nulo, ' ', @def);
      PREPARE paso FROM @sql;
      EXECUTE paso;
      DEALLOCATE PREPARE paso;
    END IF;
  END LOOP;
  CLOSE cur;
END$$
DELIMITER ;

CALL gc_liquidos_granel();
DROP PROCEDURE IF EXISTS gc_liquidos_granel;

-- Control: tiene que mostrar decimal(12,3) en todas las filas (y unidad / capacidad_envase en repuestos_stock).
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND ((TABLE_NAME IN ('ot_repuestos','presupuesto_items','ventas_mostrador','compras_proveedor','paquete_servicio_items') AND COLUMN_NAME = 'cantidad')
     OR (TABLE_NAME = 'repuestos_stock' AND COLUMN_NAME IN ('stock_actual','stock_minimo','unidad','capacidad_envase')))
 ORDER BY TABLE_NAME, COLUMN_NAME;
