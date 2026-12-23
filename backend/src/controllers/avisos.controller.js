// Campanita: cosas que requieren atención hoy. Se calcula al momento (no guarda nada).
// Cada aviso es independiente: si falta una tabla o columna, ese aviso se omite sin romper los demás.
const pool = require("../config/db");

const FALTA = (e) => ["ER_NO_SUCH_TABLE", "ER_BAD_FIELD_ERROR"].includes(e?.code);

async function intentar(fn) {
  try { return await fn(); } catch (e) { if (FALTA(e)) return null; throw e; }
}

async function listar(req, res, next) {
  try {
    const t = req.tallerId;
    const avisos = [];

    const bajos = await intentar(async () => {
      const [[r]] = await pool.query(
        "SELECT COUNT(*) AS n FROM repuestos_stock WHERE taller_id = ? AND stock_minimo > 0 AND stock_actual <= stock_minimo",
        [t],
      );
      const [nombres] = await pool.query(
        "SELECT nombre FROM repuestos_stock WHERE taller_id = ? AND stock_minimo > 0 AND stock_actual <= stock_minimo ORDER BY (stock_actual / stock_minimo) ASC, nombre LIMIT 3",
        [t],
      );
      return { n: Number(r?.n || 0), nombres: nombres.map((x) => x.nombre) };
    });
    if (bajos?.n > 0) {
      avisos.push({
        clave: "stock_bajo", nivel: "atencion", cantidad: bajos.n, ruta: "/admin/stock",
        titulo: bajos.n === 1 ? "1 artículo con poco stock" : `${bajos.n} artículos con poco stock`,
        detalle: bajos.nombres.join(", ") + (bajos.n > bajos.nombres.length ? "…" : ""),
      });
    }

    // Respondidos por el cliente desde el link y que el taller todavía no convirtió en orden ni cerró.
    const pre = await intentar(async () => {
      const [[r]] = await pool.query(
        `SELECT COUNT(*) AS n, COALESCE(SUM(respuesta_cliente = 'ACEPTADO'), 0) AS aceptados
           FROM presupuestos WHERE taller_id = ? AND estado = 'PENDIENTE' AND respuesta_cliente IS NOT NULL`,
        [t],
      );
      return { n: Number(r?.n || 0), aceptados: Number(r?.aceptados || 0) };
    });
    if (pre?.n > 0) {
      avisos.push({
        clave: "presupuestos", nivel: "atencion", cantidad: pre.n, ruta: "/admin/presupuestos",
        titulo: pre.n === 1 ? "1 presupuesto respondido" : `${pre.n} presupuestos respondidos`,
        detalle: `Aceptados: ${pre.aceptados} · Rechazados: ${pre.n - pre.aceptados}`,
      });
    }

    const sol = await intentar(async () => {
      const [[r]] = await pool.query("SELECT COUNT(*) AS n FROM solicitudes_whatsapp WHERE taller_id = ? AND estado = 'PENDIENTE'", [t]);
      return Number(r?.n || 0);
    });
    if (sol > 0) {
      avisos.push({
        clave: "solicitudes", nivel: "info", cantidad: sol, ruta: "/admin/solicitudes-whatsapp",
        titulo: sol === 1 ? "1 solicitud de WhatsApp sin atender" : `${sol} solicitudes de WhatsApp sin atender`,
        detalle: "Clientes que pidieron turno o presupuesto.",
      });
    }

    const rec = await intentar(async () => {
      const [[r]] = await pool.query(
        "SELECT COUNT(*) AS n FROM recordatorios_service WHERE taller_id = ? AND contactado = 0 AND fecha_recordatorio <= CURDATE()",
        [t],
      );
      return Number(r?.n || 0);
    });
    if (rec > 0) {
      avisos.push({
        clave: "recordatorios", nivel: "info", cantidad: rec, ruta: "/admin/recordatorios",
        titulo: rec === 1 ? "1 cliente para avisarle del service" : `${rec} clientes para avisarles del service`,
        detalle: "Ya les toca el próximo service.",
      });
    }

    res.json({ status: "success", data: avisos });
  } catch (e) { next(e); }
}

module.exports = { listar };
