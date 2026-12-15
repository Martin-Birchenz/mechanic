-- Gastos fijos mensuales del taller (sueldos, alquiler, luz, etc.). El sistema también crea esta tabla solo
-- la primera vez que se usa; este script es por si preferís dejarla lista. Se puede repetir sin problema.
CREATE TABLE IF NOT EXISTS gastos_fijos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  taller_id INT NOT NULL,
  concepto VARCHAR(120) NOT NULL,
  categoria VARCHAR(30) NOT NULL DEFAULT 'OTROS',
  monto_mensual DECIMAL(12,2) NOT NULL,
  activo TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_gf_taller (taller_id, activo)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
