-- Cuenta corriente de clientes/proveedores y transferencias entre billeteras.
-- Se puede correr más de una vez. Ejecutar en Workbench con la base "mechanic" seleccionada.
CREATE TABLE IF NOT EXISTS cuenta_corriente_mov (
  id INT NOT NULL AUTO_INCREMENT,
  taller_id INT NOT NULL,
  fecha DATE NOT NULL,
  entidad VARCHAR(150) NOT NULL,
  tipo ENUM('CARGO_CLIENTE','COBRO_CLIENTE','PAGO_PROVEEDOR') NOT NULL,
  monto DECIMAL(12,2) NOT NULL,
  metodo_pago VARCHAR(20) NULL,
  notas VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ctacte_taller_fecha (taller_id, fecha),
  CONSTRAINT fk_ctacte_taller FOREIGN KEY (taller_id) REFERENCES talleres (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS transferencias_caja (
  id INT NOT NULL AUTO_INCREMENT,
  taller_id INT NOT NULL,
  fecha DATE NOT NULL,
  origen ENUM('EFECTIVO','BANCO','MERCADO_PAGO') NOT NULL,
  destino ENUM('EFECTIVO','BANCO','MERCADO_PAGO') NOT NULL,
  monto DECIMAL(12,2) NOT NULL,
  nota VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_transf_taller_fecha (taller_id, fecha),
  CONSTRAINT fk_transf_taller FOREIGN KEY (taller_id) REFERENCES talleres (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
