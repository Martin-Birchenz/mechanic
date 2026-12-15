-- Novedades del taller: las imágenes (promos, sorteos, consejos) que se ven en la página pública.
-- Ejecutar una sola vez en Workbench con la base "mechanic" seleccionada. Se puede repetir sin problema.
CREATE TABLE IF NOT EXISTS taller_novedades (
  id INT AUTO_INCREMENT PRIMARY KEY,
  taller_id INT NOT NULL,
  imagen_url VARCHAR(500) NOT NULL,
  titulo VARCHAR(120) NULL,
  orden INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_novedades_taller (taller_id, orden),
  CONSTRAINT fk_novedades_taller FOREIGN KEY (taller_id) REFERENCES talleres (id) ON DELETE CASCADE
);
