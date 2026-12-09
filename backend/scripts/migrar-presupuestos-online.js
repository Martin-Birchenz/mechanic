// Migración: prepara la tabla `presupuestos` para que el cliente pueda ver y responder
// su presupuesto desde un link (aprobación online).
//
// Es segura de correr más de una vez (solo agrega lo que falta) y compatible con la versión
// anterior del código, así que se corre ANTES de desplegar.
//
// Uso (desde la carpeta backend, con el .env que apunta a la base a migrar):
//   node scripts/migrar-presupuestos-online.js
//
// SQL equivalente, por si preferís correrla a mano en tu cliente de MySQL:
//   ALTER TABLE presupuestos
//     ADD COLUMN token_publico VARCHAR(64) NULL DEFAULT NULL,
//     ADD UNIQUE KEY uq_presupuestos_token_publico (token_publico),
//     ADD COLUMN respuesta_cliente VARCHAR(12) NULL DEFAULT NULL,
//     ADD COLUMN respuesta_comentario VARCHAR(300) NULL DEFAULT NULL,
//     ADD COLUMN respondido_at DATETIME NULL DEFAULT NULL;
//
// No cambia el estado ni los datos de los presupuestos existentes.

const pool = require("../src/config/db");

const COLUMNAS = [
  {
    nombre: "token_publico",
    definicion: "VARCHAR(64) NULL DEFAULT NULL",
    indiceUnico: "uq_presupuestos_token_publico",
  },
  { nombre: "respuesta_cliente", definicion: "VARCHAR(12) NULL DEFAULT NULL" },
  { nombre: "respuesta_comentario", definicion: "VARCHAR(300) NULL DEFAULT NULL" },
  { nombre: "respondido_at", definicion: "DATETIME NULL DEFAULT NULL" },
];

async function existeColumna(nombre) {
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS n
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'presupuestos'
        AND COLUMN_NAME = ?`,
    [nombre],
  );
  return Number(row.n) > 0;
}

async function main() {
  for (const col of COLUMNAS) {
    if (await existeColumna(col.nombre)) {
      console.log(`[ok] presupuestos.${col.nombre} ya existe, no se toca.`);
      continue;
    }
    const indice = col.indiceUnico
      ? `, ADD UNIQUE KEY \`${col.indiceUnico}\` (${col.nombre})`
      : "";
    await pool.query(
      `ALTER TABLE presupuestos ADD COLUMN ${col.nombre} ${col.definicion}${indice}`,
    );
    console.log(`[creada] presupuestos.${col.nombre}`);
  }
  console.log("Migración terminada.");
}

main()
  .catch((err) => {
    console.error("La migración falló:", err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
