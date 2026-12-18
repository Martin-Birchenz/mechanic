// Gastos fijos mensuales (sueldos, alquiler, luz...). Se cargan una vez y cuentan todos los meses
// hasta que se pausan o se borran; las estadísticas los restan para calcular la ganancia real.
const pool = require("../config/db");
const papelera = require("./papelera.controller");

const CATEGORIAS = ["SUELDOS", "ALQUILER", "LUZ", "AGUA", "INTERNET", "IMPUESTOS", "SEGUROS", "OTROS"];
const err = (status, message) => Object.assign(new Error(message), { statusCode: status });

let tablaLista = false;
async function asegurarTabla() {
  if (tablaLista) return;
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS gastos_fijos (
      id INT AUTO_INCREMENT PRIMARY KEY,
      taller_id INT NOT NULL,
      concepto VARCHAR(120) NOT NULL,
      categoria VARCHAR(30) NOT NULL DEFAULT 'OTROS',
      monto_mensual DECIMAL(12,2) NOT NULL,
      activo TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_gf_taller (taller_id, activo)
    ) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci`);
    tablaLista = true;
  } catch (e) {
    console.error("No se pudo crear gastos_fijos:", e.message);
  }
}

function leer(body, { parcial = false } = {}) {
  const out = {};
  if (!parcial || body?.concepto !== undefined) {
    const concepto = String(body?.concepto ?? "").trim();
    if (concepto.length < 2 || concepto.length > 120) throw err(400, "Poné un concepto (por ejemplo «Sueldo de Jeremías»).");
    out.concepto = concepto;
  }
  if (!parcial || body?.monto_mensual !== undefined) {
    const monto = Number(body?.monto_mensual);
    if (!Number.isFinite(monto) || monto <= 0 || monto > 999999999) throw err(400, "El monto mensual tiene que ser mayor a 0.");
    out.monto_mensual = Math.round(monto * 100) / 100;
  }
  if (!parcial || body?.categoria !== undefined) {
    const cat = String(body?.categoria ?? "OTROS").toUpperCase();
    if (!CATEGORIAS.includes(cat)) throw err(400, "Categoría inválida.");
    out.categoria = cat;
  }
  if (body?.activo !== undefined) out.activo = body.activo ? 1 : 0;
  return out;
}

async function listar(req, res, next) {
  try {
    await asegurarTabla();
    const [filas] = await pool.query(
      "SELECT id, concepto, categoria, monto_mensual, activo, created_at FROM gastos_fijos WHERE taller_id = ? ORDER BY activo DESC, monto_mensual DESC, id DESC",
      [req.tallerId],
    );
    const total = filas.filter((f) => Number(f.activo) === 1).reduce((a, f) => a + Number(f.monto_mensual || 0), 0);
    res.json({ status: "success", data: { gastos: filas, total_mensual: Math.round(total * 100) / 100, categorias: CATEGORIAS } });
  } catch (e) {
    next(e);
  }
}

async function crear(req, res, next) {
  try {
    await asegurarTabla();
    const d = leer(req.body);
    const [r] = await pool.query(
      "INSERT INTO gastos_fijos (taller_id, concepto, categoria, monto_mensual) VALUES (?, ?, ?, ?)",
      [req.tallerId, d.concepto, d.categoria, d.monto_mensual],
    );
    res.status(201).json({ status: "success", message: "Gasto fijo agregado", data: { id: r.insertId } });
  } catch (e) {
    next(e);
  }
}

async function actualizar(req, res, next) {
  try {
    await asegurarTabla();
    const d = leer(req.body, { parcial: true });
    const cols = Object.keys(d);
    if (cols.length === 0) throw err(400, "No hay nada para cambiar.");
    const [r] = await pool.query(
      `UPDATE gastos_fijos SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ? AND taller_id = ?`,
      [...cols.map((c) => d[c]), Number(req.params.id), req.tallerId],
    );
    if (!r.affectedRows) throw err(404, "Gasto fijo no encontrado.");
    res.json({ status: "success", message: "Gasto fijo actualizado" });
  } catch (e) {
    next(e);
  }
}

async function eliminar(req, res, next) {
  try {
    await asegurarTabla();
    await papelera.archivar("gasto_fijo", req.tallerId, req.params.id, req.user?.userId);
    await pool.query("DELETE FROM gastos_fijos WHERE id = ? AND taller_id = ?", [Number(req.params.id), req.tallerId]);
    res.json({ status: "success", message: "Gasto fijo eliminado" });
  } catch (e) {
    next(e);
  }
}

module.exports = { listar, crear, actualizar, eliminar, CATEGORIAS };
