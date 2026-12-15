-- Bandeja de solicitudes de turno y presupuesto que llegan por el asistente de WhatsApp.
-- La tabla es la misma que crea el chatbot por su cuenta; este script solo se asegura de que exista
-- para que la pantalla "Solicitudes WhatsApp" funcione desde el primer día. Se puede repetir sin problema.
CREATE TABLE IF NOT EXISTS solicitudes_whatsapp (
  id INT AUTO_INCREMENT PRIMARY KEY,
  taller_id INT NOT NULL,
  telefono VARCHAR(40) NOT NULL,
  patente VARCHAR(20) NULL,
  tipo ENUM('TURNO', 'PRESUPUESTO') NOT NULL DEFAULT 'TURNO',
  detalle TEXT NOT NULL,
  franja_horaria VARCHAR(120) NULL,
  estado VARCHAR(30) NOT NULL DEFAULT 'PENDIENTE',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_taller_estado (taller_id, estado)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
