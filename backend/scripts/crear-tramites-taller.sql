-- Trámites del taller (facturación ARCA, WhatsApp): datos que carga el cliente y estado de cada uno.
-- Ejecutar una sola vez en Workbench con la base "mechanic" seleccionada. Se puede repetir sin problema.
CREATE TABLE IF NOT EXISTS taller_tramites (
  id INT AUTO_INCREMENT PRIMARY KEY,
  taller_id INT NOT NULL,
  tipo VARCHAR(30) NOT NULL,
  estado VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
  datos JSON NULL,
  nota_equipo VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_tramite_taller_tipo (taller_id, tipo),
  CONSTRAINT fk_tramites_taller FOREIGN KEY (taller_id) REFERENCES talleres (id) ON DELETE CASCADE
);
