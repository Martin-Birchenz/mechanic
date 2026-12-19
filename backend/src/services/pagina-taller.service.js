// Qué página pública muestra cada taller: la estándar o un diseño a medida.
// Sin fila = "automática" (el sistema decide por el nombre del taller, como antes).
const pool = require("../config/db");

const PAGINAS = ["estandar", "fischer", "litoral", "ozono", "sp"];

let creada = false;
async function asegurarTabla() {
  if (creada) return;
  await pool.query(
    `CREATE TABLE IF NOT EXISTS taller_pagina (
       taller_id INT NOT NULL PRIMARY KEY,
       pagina VARCHAR(30) NOT NULL,
       updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
     )`,
  );
  creada = true;
}

// Devuelve { [taller_id]: pagina } (los que no figuran son automáticos). Nunca rompe la página pública.
async function mapa() {
  try {
    await asegurarTabla();
    const [rows] = await pool.query("SELECT taller_id, pagina FROM taller_pagina");
    return Object.fromEntries(rows.map((r) => [Number(r.taller_id), r.pagina]));
  } catch {
    return {};
  }
}

async function obtener(tallerId) {
  return (await mapa())[Number(tallerId)] || null;
}

async function guardar(tallerId, pagina) {
  await asegurarTabla();
  if (!pagina || pagina === "auto") {
    await pool.query("DELETE FROM taller_pagina WHERE taller_id = ?", [tallerId]);
    return null;
  }
  if (!PAGINAS.includes(pagina)) {
    const err = new Error("Página inválida.");
    err.statusCode = 400;
    throw err;
  }
  await pool.query(
    "INSERT INTO taller_pagina (taller_id, pagina) VALUES (?, ?) ON DUPLICATE KEY UPDATE pagina = VALUES(pagina)",
    [tallerId, pagina],
  );
  return pagina;
}

module.exports = { PAGINAS, mapa, obtener, guardar };
