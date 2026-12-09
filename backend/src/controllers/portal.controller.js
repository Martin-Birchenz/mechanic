const portalService = require("../services/portal.service");

class PortalController {
  // Solo por patente: devuelve únicamente el estado.
  async obtenerEstadoPublico(req, res, next) {
    try {
      const { slug, patente } = req.params;
      const data = await portalService.consultarEstadoBasico(slug, patente);
      return res.status(200).json({ status: "success", data });
    } catch (error) {
      next(error);
    }
  }

  // Patente + últimos 4 dígitos del celular registrado: detalle completo.
  async obtenerDetallePorPatente(req, res, next) {
    try {
      const { slug, patente } = req.params;
      const data = await portalService.consultarDetallePorPatente(
        slug,
        patente,
        req.body.ultimos4,
      );
      return res.status(200).json({ status: "success", data });
    } catch (error) {
      next(error);
    }
  }

  // Link único de la orden: detalle completo.
  async obtenerDetallePorToken(req, res, next) {
    try {
      const { slug, token } = req.params;
      const data = await portalService.consultarDetallePorToken(slug, token);
      return res.status(200).json({ status: "success", data });
    } catch (error) {
      next(error);
    }
  }

  async webhookWhatsApp(req, res, next) {
    try {
      const { slug } = req.params;
      const data = await portalService.procesarMensajeWhatsApp(slug, req.body);
      return res.status(200).json({ status: "success", data });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new PortalController();
