// Migración: agrega a `talleres` el color de marca y el mensaje de bienvenida que usa el
// portal público de cada taller.
//
// Es segura de correr más de una vez (solo agrega lo que falta) y no cambia datos existentes.
//
// Uso (desde la carpeta backend, con el .env que apunta a la base a migrar):
//   node scripts/migrar-tema-portal.js
//
// SQL equivalente, por si preferís correrla a mano:
//   ALTER TABLE talleres
//     ADD COLUMN color_marca VARCHAR(7) NULL DEFAULT NULL,
//     ADD COLUMN mensaje_bienvenida VARCHAR(160) NULL DEFAULT NULL;

const pool = require("../src/config/db");

const COLUMNAS = [
  { nombre: "color_marca", definicion: "VARCHAR(7) NULL DEFAULT NULL" },
  { nombre: "mensaje_bienvenida", definicion: "VARCHAR(160) NULL DEFAULT NULL" },
];

async function existeColumna(nombre) {
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS n
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'talleres'
        AND COLUMN_NAME = ?`,
    [nombre],
  );
  return Number(row.n) > 0;
}

async function main() {
  for (const col of COLUMNAS) {
    if (await existeColumna(col.nombre)) {
      console.log(`[ok] talleres.${col.nombre} ya existe, no se toca.`);
      continue;
    }
    await pool.query(`ALTER TABLE talleres ADD COLUMN ${col.nombre} ${col.definicion}`);
    console.log(`[creada] talleres.${col.nombre}`);
  }
  console.log("Migración terminada.");
}

main()
  .catch((err) => {
    console.error("La migración falló:", err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
