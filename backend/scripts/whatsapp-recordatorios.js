// Migración: marca de "recordatorio ya enviado por WhatsApp" para no mandarlo dos veces.
//
// Segura de correr más de una vez. Se corre ANTES de desplegar:
//   node scripts/whatsapp-recordatorios.js

const pool = require("../src/config/db");

async function main() {
  const [rows] = await pool.query(
    `SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'recordatorios_service' AND COLUMN_NAME = 'whatsapp_enviado_at'`,
  );
  if (rows.length) {
    console.log("[ok] recordatorios_service.whatsapp_enviado_at ya existía.");
    return;
  }
  await pool.query(`ALTER TABLE recordatorios_service ADD COLUMN whatsapp_enviado_at DATETIME NULL`);
  console.log("[ok] recordatorios_service.whatsapp_enviado_at creada.");
}

main()
  .catch((err) => {
    console.error("La migración falló:", err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
