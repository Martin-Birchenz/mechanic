// Migración: crea la tabla `auditoria` (registro de quién hizo qué).
//
// Es segura de correr más de una vez y compatible con la versión anterior del código,
// así que se corre ANTES de desplegar.
//
// Uso (desde la carpeta backend, con el .env que apunta a la base a migrar):
//   node scripts/crear-auditoria.js
//
// SQL equivalente, por si preferís correrla a mano en tu cliente de MySQL:
//   CREATE TABLE IF NOT EXISTS auditoria (
//     id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
//     taller_id INT NOT NULL,
//     usuario_id INT NULL,
//     usuario_nombre VARCHAR(120) NULL,
//     rol VARCHAR(20) NULL,
//     accion VARCHAR(60) NOT NULL,
//     entidad VARCHAR(40) NOT NULL,
//     entidad_id VARCHAR(40) NULL,
//     detalle TEXT NULL,
//     ip VARCHAR(64) NULL,
//     created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
//     KEY idx_auditoria_taller_fecha (taller_id, created_at),
//     KEY idx_auditoria_entidad (taller_id, entidad, entidad_id)
//   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
//
// No lleva claves foráneas a propósito: el historial tiene que sobrevivir aunque se borre
// o desactive un usuario, y así no depende del tipo exacto de las columnas de tus tablas.

const pool = require("../src/config/db");

async function main() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS auditoria (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      taller_id INT NOT NULL,
      usuario_id INT NULL,
      usuario_nombre VARCHAR(120) NULL,
      rol VARCHAR(20) NULL,
      accion VARCHAR(60) NOT NULL,
      entidad VARCHAR(40) NOT NULL,
      entidad_id VARCHAR(40) NULL,
      detalle TEXT NULL,
      ip VARCHAR(64) NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_auditoria_taller_fecha (taller_id, created_at),
      KEY idx_auditoria_entidad (taller_id, entidad, entidad_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  console.log("[ok] Tabla auditoria lista.");
}

main()
  .catch((err) => {
    console.error("La migración falló:", err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
