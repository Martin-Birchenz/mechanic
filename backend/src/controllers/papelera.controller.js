// Papelera: antes de borrar un repuesto, paquete, gasto o gasto fijo se guarda una copia
// para poder recuperarlo (durante 90 días). Solo ADMIN. Si falla el guardado de la copia,
// el borrado sigue igual (no se traba el trabajo del taller por la papelera).
const pool = require("../config/db");

const err = (status, message) => Object.assign(new Error(message), { statusCode: status });
const DIAS = 90;
const IDENT = /^[A-Za-z0-9_]+$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const TIPOS = {
  repuesto: { tabla: "repuestos_stock", etiqueta: "Repuesto / producto", nombre: (r) => `${r.nombre}${r.codigo ? ` (${r.codigo})` : ""}` },
  paquete: { tabla: "paquetes_servicio", etiqueta: "Paquete de servicio", hijos: { tabla: "paquete_servicio_items", fk: "paquete_id" }, nombre: (r) => r.nombre },
  egreso: { tabla: "egresos_caja", etiqueta: "Gasto de caja", nombre: (r) => `${r.concepto} · $${Number(r.monto).toLocaleString("es-AR")}` },
  gasto_fijo: { tabla: "gastos_fijos", etiqueta: "Gasto fijo", nombre: (r) => `${r.concepto || r.nombre || "Gasto fijo"}` },
};

let lista = false;
async function asegurarTabla() {
  if (lista) return;
  await pool.query(`CREATE TABLE IF NOT EXISTS papelera (
    id INT AUTO_INCREMENT PRIMARY KEY,
    taller_id INT NOT NULL,
    tipo VARCHAR(20) NOT NULL,
    nombre VARCHAR(200) NOT NULL,
    datos LONGTEXT NOT NULL,
    usuario_id INT NULL,
    borrado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_papelera (taller_id, borrado_en)
  ) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci`);
  lista = true;
}

// Guarda la copia. Llamar justo ANTES del DELETE. Nunca lanza error.
async function archivar(tipo, tallerId, id, usuarioId) {
  try {
    const def = TIPOS[tipo];
    await asegurarTabla();
    const [[fila]] = await pool.query(`SELECT * FROM ${def.tabla} WHERE id = ? AND taller_id = ?`, [Number(id), tallerId]);
    if (!fila) return false;
    let hijos = [];
    if (def.hijos) [hijos] = await pool.query(`SELECT * FROM ${def.hijos.tabla} WHERE ${def.hijos.fk} = ?`, [Number(id)]);
    await pool.query("INSERT INTO papelera (taller_id, tipo, nombre, datos, usuario_id) VALUES (?, ?, ?, ?, ?)", [
      tallerId, tipo, String(def.nombre(fila)).slice(0, 200), JSON.stringify({ fila, hijos }), usuarioId || null,
    ]);
    return true;
  } catch (e) {
    console.error("[papelera] no se pudo guardar la copia:", e.message);
    return false;
  }
}

const revivir = (obj) => {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (!IDENT.test(k)) throw err(500, "La copia guardada tiene un dato inválido.");
    out[k] = typeof v === "string" && ISO.test(v) ? new Date(v) : v;
  }
  return out;
};

async function insertar(db, tabla, datos) {
  const cols = Object.keys(datos);
  const [r] = await db.query(`INSERT INTO ${tabla} (${cols.map((c) => `\`${c}\``).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`, cols.map((c) => datos[c]));
  return r.insertId;
}

async function listar(req, res, next) {
  try {
    await asegurarTabla();
    await pool.query("DELETE FROM papelera WHERE taller_id = ? AND borrado_en < DATE_SUB(NOW(), INTERVAL ? DAY)", [req.tallerId, DIAS]);
    const [rows] = await pool.query(
      "SELECT id, tipo, nombre, borrado_en FROM papelera WHERE taller_id = ? ORDER BY borrado_en DESC, id DESC LIMIT 200",
      [req.tallerId],
    );
    res.json({ status: "success", data: rows.map((r) => ({ ...r, etiqueta: TIPOS[r.tipo]?.etiqueta || r.tipo })), dias: DIAS });
  } catch (e) { next(e); }
}

async function restaurar(req, res, next) {
  const conn = await pool.getConnection();
  try {
    await asegurarTabla();
    const [[p]] = await conn.query("SELECT * FROM papelera WHERE id = ? AND taller_id = ?", [Number(req.params.id), req.tallerId]);
    if (!p) throw err(404, "Ya no está en la papelera.");
    const def = TIPOS[p.tipo];
    if (!def) throw err(400, "Tipo no válido.");
    const { fila, hijos = [] } = JSON.parse(p.datos);
    await conn.beginTransaction();
    const datos = revivir(fila);
    datos.taller_id = req.tallerId;
    let nuevoId;
    try {
      nuevoId = await insertar(conn, def.tabla, datos);
    } catch (e) {
      if (e.code !== "ER_DUP_ENTRY") throw e;
      // Ese número ya lo ocupa otro registro: se recupera con número nuevo.
      delete datos.id;
      nuevoId = await insertar(conn, def.tabla, datos);
    }
    if (def.hijos) {
      for (const h of hijos) {
        const d = revivir(h);
        delete d.id;
        d[def.hijos.fk] = nuevoId;
        await insertar(conn, def.hijos.tabla, d);
      }
    }
    await conn.query("DELETE FROM papelera WHERE id = ? AND taller_id = ?", [p.id, req.tallerId]);
    await conn.commit();
    res.json({ status: "success", message: `${def.etiqueta} recuperado.` });
  } catch (e) {
    try { await conn.rollback(); } catch { /* sin transacción abierta */ }
    next(e);
  } finally {
    conn.release();
  }
}

async function vaciarUno(req, res, next) {
  try {
    await asegurarTabla();
    await pool.query("DELETE FROM papelera WHERE id = ? AND taller_id = ?", [Number(req.params.id), req.tallerId]);
    res.json({ status: "success", message: "Eliminado definitivamente." });
  } catch (e) { next(e); }
}

module.exports = { archivar, listar, restaurar, vaciarUno, TIPOS };
