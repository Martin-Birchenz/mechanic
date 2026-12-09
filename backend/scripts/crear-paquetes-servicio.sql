-- Tablas para los paquetes de servicio. Se puede correr más de una vez.
-- Ejecutar en Workbench con la base "mechanic" seleccionada.
CREATE TABLE IF NOT EXISTS paquetes_servicio (
  id INT NOT NULL AUTO_INCREMENT,
  taller_id INT NOT NULL,
  nombre VARCHAR(120) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_paquetes_taller (taller_id),
  CONSTRAINT fk_paquetes_taller FOREIGN KEY (taller_id) REFERENCES talleres (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS paquete_servicio_items (
  id INT NOT NULL AUTO_INCREMENT,
  paquete_id INT NOT NULL,
  stock_item_id INT NOT NULL,
  cantidad INT NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  KEY idx_paquete_items_paquete (paquete_id),
  CONSTRAINT fk_paquete_items_paquete FOREIGN KEY (paquete_id) REFERENCES paquetes_servicio (id) ON DELETE CASCADE,
  CONSTRAINT fk_paquete_items_stock FOREIGN KEY (stock_item_id) REFERENCES repuestos_stock (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
