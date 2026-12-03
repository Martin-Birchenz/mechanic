const otService = require("../services/ot.service");
const { subirBufferACloudinary } = require("../config/cloudinary");

class OTController {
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

  async obtenerPorId(req, res, next) {
    try {
      const { id } = req.params;
      const data = await otService.obtenerDetalle(req.tallerId, Number(id));
      return res.status(200).json({ status: "success", data });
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
}

module.exports = new OTController();
