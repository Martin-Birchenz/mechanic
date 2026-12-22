const otRepository = require("../repositories/ot.repository");
const pool = require("../config/db");
const whatsapp = require("./whatsapp.service");
const publicLinkService = require("./public-link.service");

class OTService {
  async crearOrden(tallerId, data) {
    const repuestosNormalizados = Array.isArray(data?.repuestos)
      ? data.repuestos.map((r) => ({
          ...r,
          codigo: r?.codigo ? String(r.codigo).trim() : null,
          stock_item_id: r?.stock_item_id ? Number(r.stock_item_id) : null,
        }))
      : [];

    return await otRepository.createOTTransaccional(tallerId, {
      ...data,
      repuestos: repuestosNormalizados,
    });
  }

  async editarOrden(tallerId, ordenId, data) {
    const repuestos = Array.isArray(data?.repuestos)
      ? data.repuestos.map((r) => ({
          ...r,
          codigo: r?.codigo ? String(r.codigo).trim() : null,
          stock_item_id: r?.stock_item_id ? Number(r.stock_item_id) : null,
        }))
      : undefined;
    return await otRepository.actualizarOTTransaccional(tallerId, ordenId, { ...data, repuestos });
  }

  async obtenerDetalle(tallerId, ordenId) {
    const orden = await otRepository.findById(tallerId, ordenId);
    if (!orden) {
      const error = new Error(`Orden de trabajo #${ordenId} no encontrada`);
      error.statusCode = 404;
      throw error;
    }
    return orden;
  }

  async cambiarEstado(tallerId, ordenId, nuevoEstado) {
    const orden = await otRepository.findById(tallerId, ordenId);
    if (!orden) {
      const error = new Error(`Orden de trabajo #${ordenId} no encontrada`);
      error.statusCode = 404;
      throw error;
    }

    await otRepository.updateEstado(tallerId, ordenId, nuevoEstado);

    // Auto listo: aviso automático por WhatsApp (si está configurado). Nunca frena el cambio de estado.
    // notificacionEnviada es true solo si Meta aceptó el mensaje; si no, el panel abre WhatsApp manual.
    let notificacionEnviada = false;
    if (nuevoEstado === "LISTO" && orden.estado !== "LISTO" && whatsapp.configurado()) {
      try {
        const [[taller]] = await pool.query(`SELECT nombre FROM talleres WHERE id = ?`, [tallerId]);
        const { ruta } = await publicLinkService.obtenerLinkOrden(tallerId, ordenId);
        const base = String(process.env.FRONTEND_URL || "").replace(/\/$/, "");
        const r = await whatsapp.avisarAutoListo({
          orden,
          tallerNombre: taller?.nombre || "el taller",
          linkSeguimiento: base ? `${base}${ruta}` : ruta,
        });
        notificacionEnviada = r.enviado;
      } catch (err) {
        console.error(`[whatsapp] orden ${ordenId}:`, err.message);
      }
    }

    return {
      ordenId,
      estadoAnterior: orden.estado,
      nuevoEstado,
      notificacionEnviada,
      saldoPendiente: orden.saldo_pendiente,
    };
  }

  async agregarPago(tallerId, ordenId, data) {
    const orden = await otRepository.findById(tallerId, ordenId);
    if (!orden) {
      const error = new Error(`Orden de trabajo #${ordenId} no encontrada`);
      error.statusCode = 404;
      throw error;
    }

    if (orden.saldo_pendiente <= 0) {
      const error = new Error("Esta orden ya se encuentra totalmente saldada");
      error.statusCode = 400;
      throw error;
    }

    // No se puede cobrar de más: evita errores de tipeo (por ejemplo un cero de más).
    if (Number(data.monto) > Number(orden.saldo_pendiente) + 0.009) {
      const error = new Error(
        `El monto supera el saldo pendiente ($${Number(orden.saldo_pendiente).toLocaleString("es-AR")}).`,
      );
      error.statusCode = 400;
      throw error;
    }

    const pagoId = await otRepository.registrarPago(tallerId, ordenId, data);
    const ordenActualizada = await otRepository.findById(tallerId, ordenId);

    return {
      pagoId,
      montoCobrado: data.monto,
      totalPagado: ordenActualizada.total_pagado,
      saldoPendiente: ordenActualizada.saldo_pendiente,
    };
  }

  async listarOrdenes(tallerId) {
    return await otRepository.findAllByTaller(tallerId);
  }

  async agregarFotos(tallerId, ordenId, fotos) {
    const insertadas = await otRepository.agregarFotos(
      tallerId,
      ordenId,
      fotos,
    );
    if (!insertadas) {
      const error = new Error(`Orden de trabajo #${ordenId} no encontrada`);
      error.statusCode = 404;
      throw error;
    }
    return insertadas;
  }
}

module.exports = new OTService();
