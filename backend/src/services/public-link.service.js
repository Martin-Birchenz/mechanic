const crypto = require("crypto");
const pool = require("../config/db");

// Los tokens públicos son aleatorios (192 bits): no se pueden adivinar ni recorrer
// como se puede con una patente. Cada uno da acceso a UNA orden o a UN vehículo.
const TOKEN_REGEX = /^[A-Za-z0-9_-]{20,64}$/;

const TABLAS = {
  orden: "ordenes_trabajo",
  vehiculo: "vehiculos",
  presupuesto: "presupuestos",
};

// La tabla de presupuestos no tiene borrado lógico (deleted_at); las demás sí.
const filtroBorrado = (tipo) =>
  tipo === "presupuesto" ? "" : "AND deleted_at IS NULL";

const generarToken = () => crypto.randomBytes(24).toString("base64url");

function httpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

// Devuelve el token del registro; si todavía no tiene, lo crea. El UPDATE solo
// escribe si sigue vacío, así que dos pedidos simultáneos terminan con el mismo token.
async function obtenerOCrearToken(tipo, tallerId, id) {
  const tabla = TABLAS[tipo];

  if (!Number.isInteger(id) || id <= 0) {
    throw httpError("ID inválido", 400);
  }

  const [[row]] = await pool.query(
    `SELECT token_publico
       FROM ${tabla}
      WHERE id = ? AND taller_id = ? ${filtroBorrado(tipo)}
      LIMIT 1`,
    [id, tallerId],
  );
  if (!row) {
    throw httpError("Registro no encontrado", 404);
  }
  if (row.token_publico) {
    return row.token_publico;
  }

  await pool.query(
    `UPDATE ${tabla}
        SET token_publico = ?
      WHERE id = ? AND taller_id = ? AND token_publico IS NULL`,
    [generarToken(), id, tallerId],
  );

  const [[actualizado]] = await pool.query(
    `SELECT token_publico FROM ${tabla} WHERE id = ? AND taller_id = ? LIMIT 1`,
    [id, tallerId],
  );
  return actualizado.token_publico;
}

// Cambia el token por uno nuevo: el link anterior deja de funcionar en el acto.
async function regenerarToken(tipo, tallerId, id) {
  const tabla = TABLAS[tipo];

  if (!Number.isInteger(id) || id <= 0) {
    throw httpError("ID inválido", 400);
  }

  const nuevo = generarToken();
  const [resultado] = await pool.query(
    `UPDATE ${tabla}
        SET token_publico = ?
      WHERE id = ? AND taller_id = ? ${filtroBorrado(tipo)}`,
    [nuevo, id, tallerId],
  );
  if (!resultado || resultado.affectedRows === 0) {
    throw httpError("Registro no encontrado", 404);
  }
  return nuevo;
}

// Anula el link sin crear otro. Mientras nadie pida un link nuevo, no hay forma de entrar.
async function revocarToken(tipo, tallerId, id) {
  const tabla = TABLAS[tipo];

  if (!Number.isInteger(id) || id <= 0) {
    throw httpError("ID inválido", 400);
  }

  const [resultado] = await pool.query(
    `UPDATE ${tabla}
        SET token_publico = NULL
      WHERE id = ? AND taller_id = ? ${filtroBorrado(tipo)}`,
    [id, tallerId],
  );
  if (!resultado || resultado.affectedRows === 0) {
    throw httpError("Registro no encontrado", 404);
  }
}

async function slugDelTaller(tallerId) {
  const [[taller]] = await pool.query(
    "SELECT slug FROM talleres WHERE id = ? LIMIT 1",
    [tallerId],
  );
  if (!taller || !taller.slug) {
    throw httpError(
      "El taller no tiene un slug configurado para armar el link público",
      409,
    );
  }
  return taller.slug;
}

class PublicLinkService {
  // Link de seguimiento de una orden: /p/:slug/seguimiento/:token
  async obtenerLinkOrden(tallerId, ordenId) {
    const slug = await slugDelTaller(tallerId);
    const token = await obtenerOCrearToken("orden", tallerId, ordenId);
    return { token, ruta: `/p/${slug}/seguimiento/${token}` };
  }

  // Link de la libreta de historial de un vehículo: /p/:slug/historial/:token
  async obtenerLinkHistorial(tallerId, vehiculoId) {
    const slug = await slugDelTaller(tallerId);
    const token = await obtenerOCrearToken("vehiculo", tallerId, vehiculoId);
    return { token, ruta: `/p/${slug}/historial/${token}` };
  }

  async regenerarLinkOrden(tallerId, ordenId) {
    const slug = await slugDelTaller(tallerId);
    const token = await regenerarToken("orden", tallerId, ordenId);
    return { token, ruta: `/p/${slug}/seguimiento/${token}` };
  }

  async regenerarLinkHistorial(tallerId, vehiculoId) {
    const slug = await slugDelTaller(tallerId);
    const token = await regenerarToken("vehiculo", tallerId, vehiculoId);
    return { token, ruta: `/p/${slug}/historial/${token}` };
  }

  async revocarLinkOrden(tallerId, ordenId) {
    await revocarToken("orden", tallerId, ordenId);
  }

  async revocarLinkHistorial(tallerId, vehiculoId) {
    await revocarToken("vehiculo", tallerId, vehiculoId);
  }

  // Link de un presupuesto para que el cliente lo vea y responda: /p/:slug/presupuesto/:token
  async obtenerLinkPresupuesto(tallerId, presupuestoId) {
    const slug = await slugDelTaller(tallerId);
    const token = await obtenerOCrearToken("presupuesto", tallerId, presupuestoId);
    return { token, ruta: `/p/${slug}/presupuesto/${token}` };
  }

  async regenerarLinkPresupuesto(tallerId, presupuestoId) {
    const slug = await slugDelTaller(tallerId);
    const token = await regenerarToken("presupuesto", tallerId, presupuestoId);
    return { token, ruta: `/p/${slug}/presupuesto/${token}` };
  }

  async revocarLinkPresupuesto(tallerId, presupuestoId) {
    await revocarToken("presupuesto", tallerId, presupuestoId);
  }

  // Solo el token (para incluirlo en respuestas públicas ya verificadas).
  async obtenerTokenVehiculo(tallerId, vehiculoId) {
    return obtenerOCrearToken("vehiculo", tallerId, vehiculoId);
  }
}

module.exports = new PublicLinkService();
module.exports.TOKEN_REGEX = TOKEN_REGEX;
