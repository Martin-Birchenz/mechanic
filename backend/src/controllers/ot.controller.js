const otService = require("../services/ot.service");
const { subirBufferACloudinary } = require("../config/cloudinary");
const arcaService = require("../services/arca.service");
const publicLinkService = require("../services/public-link.service");

class OTController {
  async obtenerLinkPublico(req, res, next) {
    try {
      const data = await publicLinkService.obtenerLinkOrden(
        req.tallerId,
        Number(req.params.id),
      );
      return res.status(200).json({ status: "success", data });
    } catch (error) {
      next(error);
    }
  }

  async regenerarLinkPublico(req, res, next) {
    try {
      const data = await publicLinkService.regenerarLinkOrden(
        req.tallerId,
        Number(req.params.id),
      );
      return res.status(200).json({
        status: "success",
        message: "Link nuevo generado. El anterior ya no funciona.",
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  async revocarLinkPublico(req, res, next) {
    try {
      await publicLinkService.revocarLinkOrden(
        req.tallerId,
        Number(req.params.id),
      );
      return res.status(200).json({
        status: "success",
        message: "Link anulado. El cliente ya no puede entrar con él.",
      });
    } catch (error) {
      next(error);
    }
  }

  async crear(req, res, next) {
    try {
      const result = await otService.crearOrden(req.tallerId, req.body);
      return res.status(201).json({
        status: "success",
        message: `Orden de trabajo #${result.ordenId} generada exitosamente`,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async editar(req, res, next) {
    try {
      const result = await otService.editarOrden(req.tallerId, Number(req.params.id), req.body);
      return res.status(200).json({ status: "success", message: `Orden #${result.ordenId} actualizada`, data: result });
    } catch (error) {
      next(error);
    }
  }

  async obtenerPorId(req, res, next) {
    try {
      const { id } = req.params;
      const data = await otService.obtenerDetalle(req.tallerId, Number(id));
      // Si la orden ya tiene comprobante, se devuelve para que el panel lo muestre al reabrirla.
      // Es un dato extra: si la consulta falla, la orden se abre igual.
      let comprobante_arca = null;
      try {
        comprobante_arca = await arcaService.obtenerComprobanteDeOrden(
          req.tallerId,
          Number(id),
        );
      } catch (errComprobante) {
        console.error(
          "No se pudo consultar el comprobante de la orden:",
          errComprobante.message,
        );
      }
      return res
        .status(200)
        .json({ status: "success", data: { ...data, comprobante_arca } });
    } catch (error) {
      next(error);
    }
  }

  async cambiarEstado(req, res, next) {
    try {
      const { id } = req.params;
      const { estado } = req.body;
      const result = await otService.cambiarEstado(
        req.tallerId,
        Number(id),
        estado,
      );
      return res.status(200).json({
        status: "success",
        message: `Estado actualizado a ${estado}`,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async registrarCobro(req, res, next) {
    try {
      const { id } = req.params;
      const result = await otService.agregarPago(
        req.tallerId,
        Number(id),
        req.body,
      );
      return res.status(201).json({
        status: "success",
        message: "Cobro registrado correctamente",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async listar(req, res, next) {
    try {
      const data = await otService.listarOrdenes(req.tallerId);
      return res.status(200).json({ status: "success", data });
    } catch (error) {
      next(error);
    }
  }

  async agregarFotos(req, res, next) {
    try {
      const { id } = req.params;
      const etiqueta = req.body?.etiqueta || null;
      const fotos = [];

      if (Array.isArray(req.files) && req.files.length > 0) {
        for (const archivo of req.files) {
          const url = await subirBufferACloudinary(
            archivo.buffer,
            "gestorcar/ordenes",
          );
          fotos.push({ url, etiqueta });
        }
      }

      if (Array.isArray(req.body?.fotos)) {
        for (const f of req.body.fotos) {
          if (typeof f === "string" && f.trim()) {
            fotos.push({ url: f.trim(), etiqueta });
          } else if (f?.url) {
            fotos.push({
              url: String(f.url).trim(),
              etiqueta: f.etiqueta || etiqueta,
            });
          }
        }
      } else if (req.body?.url) {
        fotos.push({ url: String(req.body.url).trim(), etiqueta });
      }

      const data = await otService.agregarFotos(
        req.tallerId,
        Number(id),
        fotos,
      );
      return res.status(201).json({
        status: "success",
        message: "Fotos agregadas a la orden de trabajo",
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  async facturarArca(req, res, next) {
    try {
      const { id } = req.params;
      const orden = await otService.obtenerDetalle(req.tallerId, Number(id));

      const importeBase =
        req.body?.importe_total !== undefined
          ? Number(req.body.importe_total)
          : Number(orden.total_final || 0);

      const comprobante = await arcaService.emitirComprobante(req.tallerId, {
        orden_id: Number(id),
        cbte_tipo: req.body?.cbte_tipo, // si no viene: 11 (Factura C) o 6 (B) según la condición del taller; 1 = Factura A
        doc_tipo: req.body?.doc_tipo || 99, // 99 = Consumidor Final; 80 = CUIT; 96 = DNI
        doc_nro: req.body?.doc_nro || "0",
        importe_total: importeBase,
        receptor_nombre: orden.cliente_nombre,
        descripcion_general: `Reparación y servicios - Orden de trabajo N° ${id} (${[orden.marca, orden.modelo, orden.patente].filter(Boolean).join(" ")})`,
        detalle: [
          ...(Array.isArray(orden.repuestos) ? orden.repuestos : []).map((r) => ({
            codigo: r.codigo,
            descripcion: r.descripcion,
            cantidad: r.cantidad,
            subtotal: r.subtotal,
          })),
          { descripcion: "Mano de obra", cantidad: 1, subtotal: Number(orden.total_mano_obra || 0) },
        ],
        importe_neto: req.body?.importe_neto,
        importe_iva: req.body?.importe_iva,
      });

      return res.status(201).json({
        status: "success",
        message: comprobante.simulado
          ? `Comprobante DE PRUEBA #${comprobante.cbte_nro} emitido (sin validez fiscal)`
          : `Comprobante #${comprobante.cbte_nro} emitido (CAE: ${comprobante.cae})`,
        data: comprobante,
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new OTController();
