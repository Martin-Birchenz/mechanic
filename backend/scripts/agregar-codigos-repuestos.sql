-- Guarda el código y el vínculo con el stock en los ítems de órdenes y presupuestos.
-- Ejecutar en Workbench con la base "mechanic" seleccionada.
-- Si una columna ya existe, MySQL avisa "Duplicate column name": no pasa nada, seguí con la siguiente línea.

ALTER TABLE ot_repuestos ADD COLUMN stock_item_id INT NULL;
ALTER TABLE ot_repuestos ADD COLUMN codigo VARCHAR(60) NULL;

ALTER TABLE presupuesto_items ADD COLUMN stock_item_id INT NULL;
ALTER TABLE presupuesto_items ADD COLUMN codigo VARCHAR(60) NULL;

-- Control: cada consulta tiene que listar stock_item_id y codigo
SHOW COLUMNS FROM ot_repuestos;
SHOW COLUMNS FROM presupuesto_items;
