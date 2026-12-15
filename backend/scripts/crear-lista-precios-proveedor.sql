-- Lista de precios de proveedores (mayoristas) y vínculo con los artículos del stock.
-- Se puede correr más de una vez. Ejecutar en Workbench con la base "mechanic" seleccionada.
CREATE TABLE IF NOT EXISTS lista_precios_proveedor (
  id INT NOT NULL AUTO_INCREMENT,
  taller_id INT NOT NULL,
  marca VARCHAR(80) NOT NULL,
  codigo VARCHAR(80) NULL,
  descripcion VARCHAR(255) NOT NULL,
  rubro VARCHAR(100) NULL,
  presentacion VARCHAR(40) NULL,
  precio DECIMAL(12,2) NOT NULL,
  precio_anterior DECIMAL(12,2) NULL,
  fecha_lista DATE NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_lista_taller_marca (taller_id, marca),
  CONSTRAINT fk_lista_taller FOREIGN KEY (taller_id) REFERENCES talleres (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS stock_lista_vinculo (
  stock_item_id INT NOT NULL,
  lista_item_id INT NOT NULL,
  taller_id INT NOT NULL,
  PRIMARY KEY (stock_item_id),
  KEY idx_vinculo_lista (lista_item_id),
  CONSTRAINT fk_vinculo_stock FOREIGN KEY (stock_item_id) REFERENCES repuestos_stock (id) ON DELETE CASCADE,
  CONSTRAINT fk_vinculo_lista FOREIGN KEY (lista_item_id) REFERENCES lista_precios_proveedor (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
