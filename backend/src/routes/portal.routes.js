const { Router } = require("express");
const pool = require("../config/db");
const portalRepository = require("../repositories/portal.repository");
const portalController = require("../controllers/portal.controller");
const validate = require("../middlewares/validate.middleware");
const { detallePorPatenteSchema } = require("../schemas/portal.schema");
const { respuestaPresupuestoSchema } = require("../schemas/presupuesto-publico.schema");
const presupuestoPublicoService = require("../services/presupuesto-publico.service");
const {
  detallePatenteLimiter,
  detalleIpLimiter,
  linkIpLimiter,
  estadoIpLimiter,
  estadoTallerLimiter,
} = require("../middlewares/rateLimit.middleware");
const turnstile = require("../middlewares/turnstile.middleware");
const paginaTaller = require("../services/pagina-taller.service");
const { TOKEN_REGEX } = require("../services/public-link.service");

const router = Router();

// Los links personales llevan datos privados: que no se guarden en caches ni se
// filtren por el "referer" a otros sitios.
const privado = (req, res, next) => {
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");
  next();
};

const MENSAJE_LINK_INVALIDO =
  "Link inválido o vencido. Pedile al taller que te envíe uno nuevo.";

// Datos públicos del taller por slug
router.get("/:slug", async (req, res, next) => {
  try {
    const slug = String(req.params.slug || "")
      .trim()
      .toLowerCase();
    const taller = await portalRepository.findTallerBySlug(slug);

    if (!taller) {
      const err = new Error(
        "Taller no encontrado o portal público deshabilitado",
      );
      err.statusCode = 404;
      return next(err);
    }

    // Novedades del taller; si la tabla todavía no existe, la página sigue andando sin ellas.
    let novedades = [];
    try {
      const [rows] = await pool.query(
        "SELECT id, imagen_url, titulo FROM taller_novedades WHERE taller_id = ? ORDER BY id DESC LIMIT 8",
        [taller.id],
      );
      novedades = rows;
    } catch {
      novedades = [];
    }

    return res.status(200).json({ status: "success", data: { ...taller, novedades, pagina: await paginaTaller.obtener(taller.id) } });
  } catch (error) {
    next(error);
  }
});

// Estado del vehículo por patente: SOLO el estado (sin importes, fotos ni datos del cliente)
router.get("/:slug/patente/:patente", privado, turnstile, estadoIpLimiter, estadoTallerLimiter, (req, res, next) =>
  portalController.obtenerEstadoPublico(req, res, next),
);

// Detalle completo con patente + últimos 4 dígitos del celular registrado (POST: no queda en la URL)
router.post(
  "/:slug/patente/:patente/detalle",
  detalleIpLimiter,
  detallePatenteLimiter,
  validate(detallePorPatenteSchema),
  (req, res, next) => portalController.obtenerDetallePorPatente(req, res, next),
);

// Detalle completo con el link único de la orden
router.get("/:slug/seguimiento/:token", privado, linkIpLimiter, (req, res, next) =>
  portalController.obtenerDetallePorToken(req, res, next),
);

// Historial público compartible por link único del vehículo (solo lectura)
// Presupuesto con link único: el cliente lo ve y responde (acepta o rechaza).
router.get("/:slug/presupuesto/:token", privado, linkIpLimiter, async (req, res, next) => {
  try {
    const data = await presupuestoPublicoService.obtener(
      req.params.slug,
      req.params.token,
    );
    return res.status(200).json({ status: "success", data });
  } catch (error) {
    next(error);
  }
});

router.post(
  "/:slug/presupuesto/:token/respuesta",
  validate(respuestaPresupuestoSchema),
  async (req, res, next) => {
    try {
      const data = await presupuestoPublicoService.responder(
        req.params.slug,
        req.params.token,
        req.body,
        req.ip,
      );
      return res.status(200).json({
        status: "success",
        message: "Registramos tu respuesta. El taller se va a comunicar con vos.",
        data,
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get("/:slug/historial/:token", privado, linkIpLimiter, async (req, res, next) => {
  try {
    const slug = String(req.params.slug || "")
      .trim()
      .toLowerCase();
    const token = String(req.params.token || "");

    const taller = await portalRepository.findTallerBySlug(slug);
    if (!taller) {
      const err = new Error("Taller no encontrado");
      err.statusCode = 404;
      return next(err);
    }

    if (!TOKEN_REGEX.test(token)) {
      const err = new Error(MENSAJE_LINK_INVALIDO);
      err.statusCode = 404;
      return next(err);
    }

    const [[vehiculo]] = await pool.query(
      `SELECT id, patente, marca, modelo, anio, kilometraje
       FROM vehiculos
       WHERE taller_id = ?
         AND token_publico = ?
         AND deleted_at IS NULL
       LIMIT 1`,
      [taller.id, token],
    );

    if (!vehiculo) {
      const err = new Error(MENSAJE_LINK_INVALIDO);
      err.statusCode = 404;
      return next(err);
    }

    const [ordenes] = await pool.query(
      `SELECT 
        ot.id AS orden_id,
        ot.estado,
        ot.falla_declarada,
        ot.kilometraje_ingreso,
        ot.fecha_ingreso,
        ot.fecha_entrega,
        COALESCE(
          (SELECT JSON_ARRAYAGG(
            JSON_OBJECT('descripcion', r.descripcion, 'cantidad', r.cantidad)
          ) FROM ot_repuestos r WHERE r.orden_id = ot.id),
          JSON_ARRAY()
        ) AS repuestos
       FROM ordenes_trabajo ot
       WHERE ot.vehiculo_id = ? AND ot.taller_id = ? AND ot.deleted_at IS NULL
       ORDER BY ot.fecha_ingreso DESC`,
      [vehiculo.id, taller.id],
    );

    const historial = ordenes.map((o) => ({
      ...o,
      repuestos:
        typeof o.repuestos === "string"
          ? JSON.parse(o.repuestos)
          : o.repuestos || [],
    }));

    return res.status(200).json({
      status: "success",
      data: { taller, vehiculo, historial },
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
