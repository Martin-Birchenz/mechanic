// Migración: agrega la columna `token_publico` a ordenes_trabajo y vehiculos.
//
// Es segura de correr más de una vez (solo agrega lo que falta) y es compatible
// con la versión anterior del código, así que se corre ANTES de desplegar.
//
// Uso (desde la carpeta backend, con el .env que apunta a la base a migrar):
//   node scripts/migrar-tokens-publicos.js
//
// SQL equivalente, por si preferís correrla a mano en tu cliente de MySQL:
//   ALTER TABLE ordenes_trabajo
//     ADD COLUMN token_publico VARCHAR(64) NULL DEFAULT NULL,
//     ADD UNIQUE KEY uq_ordenes_trabajo_token_publico (token_publico);
//   ALTER TABLE vehiculos
//     ADD COLUMN token_publico VARCHAR(64) NULL DEFAULT NULL,
//     ADD UNIQUE KEY uq_vehiculos_token_publico (token_publico);
//
// No hace falta rellenar los registros existentes: el token de cada orden o
// vehículo se genera la primera vez que se pide su link.

const pool = require("../src/config/db");

const TABLAS = ["ordenes_trabajo", "vehiculos"];

async function existeColumna(tabla) {
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS n
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND COLUMN_NAME = 'token_publico'`,
    [tabla],
  );
  return Number(row.n) > 0;
}

async function main() {
  for (const tabla of TABLAS) {
    if (await existeColumna(tabla)) {
      console.log(`[ok] ${tabla}: la columna token_publico ya existe, no se toca.`);
      continue;
    }
    await pool.query(
      `ALTER TABLE \`${tabla}\`
         ADD COLUMN token_publico VARCHAR(64) NULL DEFAULT NULL,
         ADD UNIQUE KEY \`uq_${tabla}_token_publico\` (token_publico)`,
    );
    console.log(`[creada] ${tabla}: columna token_publico agregada.`);
  }
  console.log("Migración terminada.");
}

main()
  .catch((err) => {
    console.error("La migración falló:", err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
