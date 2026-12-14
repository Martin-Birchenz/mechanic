const pool = require("../config/db");

const ESTADOS = ["PENDIENTE", "ATENDIDA", "DESCARTADA"];
const err = (status, message) => Object.assign(new Error(message), { statusCode: status });
// La tabla la crea el chatbot cuando llega la primera solicitud: antes de eso simplemente no hay nada.
const sinTabla = (e) => e?.code === "ER_NO_SUCH_TABLE";

async function listar(req, res, next) {
  try {
    const estado = String(req.query.estado || "").toUpperCase();
    const filtro = ESTADOS.includes(estado) ? estado : null;
    let filas = [];
    try {
      [filas] = await pool.query(
        `SELECT s.id, s.telefono, s.patente, s.tipo, s.detalle, s.franja_horaria, s.estado, s.created_at,
                v.marca, v.modelo, c.nombre_completo AS cliente_nombre
         FROM solicitudes_whatsapp s
         LEFT JOIN vehiculos v
           ON v.taller_id = s.taller_id AND v.deleted_at IS NULL
          AND REPLACE(UPPER(TRIM(v.patente)), ' ', '') = (s.patente COLLATE utf8mb4_unicode_ci)
         LEFT JOIN clientes c ON c.id = v.cliente_id AND c.taller_id = s.taller_id
         WHERE s.taller_id = ? ${filtro ? "AND s.estado = ?" : ""}
         ORDER BY (s.estado = 'PENDIENTE') DESC, s.id DESC
         LIMIT 200`,
        filtro ? [req.tallerId, filtro] : [req.tallerId],
      );
    } catch (e) {
      if (!sinTabla(e)) throw e;
    }
    res.json({ status: "success", data: filas });
  } catch (e) {
    next(e);
  }
}

async function pendientes(req, res, next) {
  try {
    let n = 0;
    try {
      const [[r]] = await pool.query(
        "SELECT COUNT(*) AS n FROM solicitudes_whatsapp WHERE taller_id = ? AND estado = 'PENDIENTE'",
        [req.tallerId],
      );
      n = Number(r?.n || 0);
    } catch (e) {
      if (!sinTabla(e)) throw e;
    }
    res.json({ status: "success", data: { pendientes: n } });
  } catch (e) {
    next(e);
  }
}

async function cambiarEstado(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw err(400, "Solicitud inválida.");
    const estado = String(req.body?.estado || "").toUpperCase();
    if (!ESTADOS.includes(estado)) throw err(400, "Estado inválido.");
    let r;
    try {
      [r] = await pool.query(
        "UPDATE solicitudes_whatsapp SET estado = ? WHERE id = ? AND taller_id = ?",
        [estado, id, req.tallerId],
      );
    } catch (e) {
      if (sinTabla(e)) throw err(404, "Solicitud no encontrada.");
      throw e;
    }
    if (!r.affectedRows) throw err(404, "Solicitud no encontrada.");
    res.json({ status: "success", data: { id, estado } });
  } catch (e) {
    next(e);
  }
}

module.exports = { listar, pendientes, cambiarEstado };
