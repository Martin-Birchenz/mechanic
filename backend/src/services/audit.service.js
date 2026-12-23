// Registro de auditoría: quién hizo qué y cuándo dentro de cada taller.
//
// Regla de oro: auditar NUNCA debe romper la operación. Si la tabla no existe todavía
// (migración sin correr) o la base falla, se loguea el error y la operación sigue.

const pool = require("../config/db");

// Claves que jamás se guardan, vengan de donde vengan.
const CLAVES_SENSIBLES = /pass|clave|key|pem|token|secret|cert/i;
const MAX_TEXTO = 200;
const MAX_DETALLE = 2000;

function limpiarDetalle(detalle) {
  if (!detalle || typeof detalle !== "object") return null;
  const salida = {};
  for (const [k, v] of Object.entries(detalle)) {
    if (CLAVES_SENSIBLES.test(k)) continue;
    if (v === undefined || typeof v === "function") continue;
    if (typeof v === "string") salida[k] = v.slice(0, MAX_TEXTO);
    else if (v === null || typeof v === "number" || typeof v === "boolean") salida[k] = v;
    else if (Array.isArray(v)) salida[k] = v.length;
    else salida[k] = String(JSON.stringify(v)).slice(0, MAX_TEXTO);
  }
  if (Object.keys(salida).length === 0) return null;
  const texto = JSON.stringify(salida);
  return texto.length > MAX_DETALLE ? texto.slice(0, MAX_DETALLE) : texto;
}

async function registrar({
  tallerId,
  usuario,
  accion,
  entidad,
  entidadId,
  detalle,
  ip,
}) {
  try {
    if (!tallerId) return;
    await pool.query(
      `INSERT INTO auditoria
         (taller_id, usuario_id, usuario_nombre, rol, accion, entidad, entidad_id, detalle, ip)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        tallerId,
        usuario?.userId ?? null,
        usuario?.nombre ? String(usuario.nombre).slice(0, 120) : null,
        usuario?.rol ?? null,
        accion,
        entidad,
        entidadId !== undefined && entidadId !== null ? String(entidadId).slice(0, 40) : null,
        limpiarDetalle(detalle),
        ip ? String(ip).slice(0, 64) : null,
      ],
    );
  } catch (err) {
    console.error("[auditoria] No se pudo registrar el evento:", err.message);
  }
}

const LIMITE_MAXIMO = 200;

// Un taller ve solo lo suyo. Va aparte de listarTodos para que un tallerId vacío nunca abra todo.
const listar = (tallerId, filtros = {}) => consultar(["a.taller_id = ?"], [tallerId], filtros);

// Consola central (solo SUPERADMIN): todos los talleres, o uno si viene taller_id.
const listarTodos = (filtros = {}) =>
  filtros.taller_id ? listar(Number(filtros.taller_id) || 0, filtros) : consultar([], [], filtros);

async function consultar(condiciones, valores, filtros) {
  const where = [...condiciones];
  const params = [...valores];

  if (filtros.entidad) {
    where.push("a.entidad = ?");
    params.push(String(filtros.entidad));
  }
  if (filtros.entidad_id) {
    where.push("a.entidad_id = ?");
    params.push(String(filtros.entidad_id));
  }
  if (filtros.accion) {
    where.push("a.accion = ?");
    params.push(String(filtros.accion));
  }
  if (filtros.usuario_id && Number.isInteger(Number(filtros.usuario_id))) {
    where.push("a.usuario_id = ?");
    params.push(Number(filtros.usuario_id));
  }
  if (filtros.desde && /^\d{4}-\d{2}-\d{2}$/.test(filtros.desde)) {
    where.push("a.created_at >= ?");
    params.push(`${filtros.desde} 00:00:00`);
  }
  if (filtros.hasta && /^\d{4}-\d{2}-\d{2}$/.test(filtros.hasta)) {
    where.push("a.created_at <= ?");
    params.push(`${filtros.hasta} 23:59:59`);
  }

  const limite = Math.min(
    Math.max(parseInt(filtros.limit, 10) || 50, 1),
    LIMITE_MAXIMO,
  );
  const offset = Math.max(parseInt(filtros.offset, 10) || 0, 0);

  const [rows] = await pool.query(
    `SELECT a.id, a.taller_id, a.usuario_id, a.usuario_nombre, a.rol, a.accion, a.entidad,
            a.entidad_id, a.detalle, a.ip, a.created_at
       FROM auditoria a
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY a.id DESC
      LIMIT ? OFFSET ?`,
    [...params, limite, offset],
  );

  return rows.map((r) => {
    let detalle = r.detalle;
    if (typeof detalle === "string") {
      try {
        detalle = JSON.parse(detalle);
      } catch {
        detalle = null;
      }
    }
    return { ...r, detalle };
  });
}

module.exports = { registrar, listar, listarTodos, limpiarDetalle };
