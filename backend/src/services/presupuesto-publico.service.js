const pool = require("../config/db");
const portalRepository = require("../repositories/portal.repository");
const auditService = require("./audit.service");
const { TOKEN_REGEX } = require("./public-link.service");

const MENSAJE_LINK_INVALIDO =
  "Link inválido o vencido. Pedile al taller que te envíe uno nuevo.";
const DIA_MS = 24 * 60 * 60 * 1000;

function httpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

// Taller por slug + presupuesto por token. Siempre se filtra por el taller del slug, así un
// token de otro taller no sirve acá. Devuelve el presupuesto con sus ítems.
async function buscar(slug, token) {
  const taller = await portalRepository.findTallerBySlug(
    String(slug || "").trim().toLowerCase(),
  );
  if (!taller) throw httpError("Taller no encontrado", 404);

  if (!TOKEN_REGEX.test(String(token || ""))) {
    throw httpError(MENSAJE_LINK_INVALIDO, 404);
  }

  const [[fila]] = await pool.query(
    `SELECT p.id, p.estado, p.falla_declarada, p.validez_dias, p.total_mano_obra,
            p.total_repuestos, p.total_final, p.created_at,
            p.respuesta_cliente, p.respuesta_comentario, p.respondido_at,
            v.patente, v.marca, v.modelo,
            COALESCE(
              (SELECT JSON_ARRAYAGG(
                 JSON_OBJECT(
                   'descripcion', pi.descripcion,
                   'cantidad', pi.cantidad,
                   'precio_unitario', pi.precio_unitario,
                   'subtotal', pi.subtotal
                 )
               ) FROM presupuesto_items pi WHERE pi.presupuesto_id = p.id),
              JSON_ARRAY()
            ) AS items
       FROM presupuestos p
      INNER JOIN vehiculos v ON p.vehiculo_id = v.id
      WHERE p.taller_id = ? AND p.token_publico = ?
      LIMIT 1`,
    [taller.id, String(token)],
  );
  if (!fila) throw httpError(MENSAJE_LINK_INVALIDO, 404);

  return { taller, fila };
}

function venceEl(fila) {
  const creado = new Date(fila.created_at);
  if (Number.isNaN(creado.getTime())) return null;
  return new Date(creado.getTime() + (Number(fila.validez_dias) || 15) * DIA_MS);
}

function armarRespuesta(taller, fila) {
  const vence = venceEl(fila);
  const items = (
    typeof fila.items === "string" ? JSON.parse(fila.items) : fila.items || []
  ).map((i) => ({
    descripcion: i.descripcion,
    cantidad: Number(i.cantidad),
    precio_unitario: Number(i.precio_unitario),
    subtotal: Number(i.subtotal),
  }));

  // Solo lo que el cliente necesita ver: sin teléfono, sin costos internos, sin notas.
  return {
    taller: {
      nombre: taller.nombre,
      telefono: taller.telefono || null,
      logo_url: taller.logo_url || null,
      color_marca: taller.color_marca || null,
    },
    vehiculo: { patente: fila.patente, marca: fila.marca, modelo: fila.modelo },
    presupuesto: {
      numero: fila.id,
      estado: fila.estado,
      trabajo: fila.falla_declarada,
      items,
      total_repuestos: Number(fila.total_repuestos),
      mano_obra: Number(fila.total_mano_obra),
      total: Number(fila.total_final),
      validez_dias: Number(fila.validez_dias),
      vence_el: vence ? vence.toISOString() : null,
      vencido: Boolean(vence && vence.getTime() < Date.now()),
      respuesta: fila.respuesta_cliente
        ? {
            valor: fila.respuesta_cliente,
            comentario: fila.respuesta_comentario || null,
            fecha: fila.respondido_at || null,
          }
        : null,
    },
  };
}

class PresupuestoPublicoService {
  async obtener(slug, token) {
    const { taller, fila } = await buscar(slug, token);
    return armarRespuesta(taller, fila);
  }

  async responder(slug, token, { respuesta, comentario }, ip) {
    const { taller, fila } = await buscar(slug, token);

    if (fila.respuesta_cliente) {
      throw httpError("Este presupuesto ya tiene una respuesta.", 409);
    }
    if (fila.estado !== "PENDIENTE") {
      throw httpError(
        "El taller ya resolvió este presupuesto. Comunicate con ellos si tenés dudas.",
        409,
      );
    }
    const vence = venceEl(fila);
    if (vence && vence.getTime() < Date.now()) {
      throw httpError(
        "Este presupuesto está vencido. Pedile al taller que te pase uno actualizado.",
        409,
      );
    }

    // Solo escribe si sigue pendiente y sin respuesta: dos toques seguidos no pisan nada.
    const [resultado] = await pool.query(
      `UPDATE presupuestos
          SET respuesta_cliente = ?, respuesta_comentario = ?, respondido_at = NOW()
        WHERE id = ? AND taller_id = ? AND token_publico = ?
          AND estado = 'PENDIENTE' AND respuesta_cliente IS NULL`,
      [respuesta, comentario || null, fila.id, taller.id, String(token)],
    );
    if (!resultado || resultado.affectedRows === 0) {
      throw httpError("Este presupuesto ya tiene una respuesta.", 409);
    }

    // Queda en el historial de movimientos del taller (sin datos personales del cliente).
    auditService.registrar({
      tallerId: taller.id,
      usuario: { nombre: "Cliente (link del presupuesto)", rol: "CLIENTE" },
      accion: "RESPUESTA_CLIENTE",
      entidad: "presupuesto",
      entidadId: fila.id,
      detalle: { respuesta, comentario: comentario || undefined },
      ip,
    });

    return { respuesta };
  }
}

module.exports = new PresupuestoPublicoService();
