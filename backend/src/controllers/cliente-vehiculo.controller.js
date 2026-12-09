const service = require("../services/cliente-vehiculo.service");
const repo = require("../repositories/cliente-vehiculo.repository");
const { subirBufferACloudinary } = require("../config/cloudinary");
const publicLinkService = require("../services/public-link.service");

function toEnteroSeguro(valor, fallback = null) {
  if (valor === undefined || valor === null || valor === "") return fallback;
  const limpio = String(valor).trim().replace(/\s+/g, "").replace(/[.,]/g, "");
  const num = parseInt(limpio, 10);
  return Number.isNaN(num) ? fallback : Math.max(0, num);
}

class ClienteVehiculoController {
  async obtenerLinkHistorial(req, res, next) {
    try {
      const data = await publicLinkService.obtenerLinkHistorial(
        req.tallerId,
        Number(req.params.id),
      );
      return res.status(200).json({ status: "success", data });
    } catch (error) {
      next(error);
    }
  }

  async regenerarLinkHistorial(req, res, next) {
    try {
      const data = await publicLinkService.regenerarLinkHistorial(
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

  async revocarLinkHistorial(req, res, next) {
    try {
      await publicLinkService.revocarLinkHistorial(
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

  async obtenerCuenta(req, res, next) {
    try {
      const data = await service.obtenerCuentaCliente(req.tallerId, Number(req.params.clienteId));
      return res.status(200).json({ status: "success", data });
    } catch (error) {
      next(error);
    }
  }

  async obtenerPorPatente(req, res, next) {
    try {
      const { patente } = req.params;
      const data = await service.obtenerFichaClinica(req.tallerId, patente);
      return res.status(200).json({ status: "success", data });
    } catch (error) {
      next(error);
    }
  }

  async registrar(req, res, next) {
    try {
      const payload = { ...(req.body || {}) };
      if (payload.anio !== undefined) {
        payload.anio = toEnteroSeguro(payload.anio, null);
      }
      if (payload.kilometraje !== undefined) {
        payload.kilometraje = toEnteroSeguro(payload.kilometraje, 0);
      }
      if (req.file?.buffer) {
        payload.foto_url = await subirBufferACloudinary(
          req.file.buffer,
          "gestorcar/vehiculos",
        );
      }

      const data = await service.registrarIngresoInicial(req.tallerId, payload);
      return res.status(201).json({
        status: "success",
        message: "Cliente y vehículo registrados correctamente",
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  async actualizar(req, res, next) {
    try {
      const vehiculoId = toEnteroSeguro(req.params.id, null);
      if (!vehiculoId) {
        return res.status(400).json({
          status: "error",
          message: "ID de vehículo inválido.",
        });
      }

      const body = req.body || {};
      const actual = await repo.findById(req.tallerId, vehiculoId);
      if (!actual) {
        return res.status(404).json({
          status: "error",
          message: "Vehículo no encontrado.",
        });
      }

      let fotoUrl;
      if (req.file?.buffer) {
        fotoUrl = await subirBufferACloudinary(
          req.file.buffer,
          "gestorcar/vehiculos",
        );
      } else if (body.foto_url !== undefined) {
        fotoUrl = body.foto_url ? String(body.foto_url).trim() : null;
      }

      const datosActualizados = {
        cliente_id: actual.cliente_id,
        nombre_completo:
          body.nombre_completo !== undefined
            ? String(body.nombre_completo).trim()
            : actual.cliente_nombre,
        telefono:
          body.telefono !== undefined
            ? String(body.telefono).trim()
            : actual.cliente_telefono,
        email:
          body.email !== undefined
            ? String(body.email).trim() || null
            : actual.cliente_email,
        patente:
          body.patente !== undefined
            ? String(body.patente).trim().toUpperCase().replace(/\s+/g, "")
            : actual.patente,
        marca:
          body.marca !== undefined ? String(body.marca).trim() : actual.marca,
        modelo:
          body.modelo !== undefined
            ? String(body.modelo).trim()
            : actual.modelo,
        anio:
          body.anio !== undefined
            ? toEnteroSeguro(body.anio, null)
            : actual.anio,
        kilometraje:
          body.kilometraje !== undefined
            ? toEnteroSeguro(body.kilometraje, 0)
            : actual.kilometraje,
        foto_url: fotoUrl !== undefined ? fotoUrl : actual.foto_url,
      };

      await repo.updateClienteVehiculoTransaccional(
        req.tallerId,
        vehiculoId,
        datosActualizados,
      );

      return res.status(200).json({
        status: "success",
        message: "Cliente y vehículo actualizados correctamente",
        data: {
          vehiculo_id: vehiculoId,
          patente: datosActualizados.patente,
          foto_url: datosActualizados.foto_url,
        },
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new ClienteVehiculoController();
