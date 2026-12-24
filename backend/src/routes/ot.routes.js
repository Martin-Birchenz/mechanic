const { Router } = require("express");
const controller = require("../controllers/ot.controller");
const validate = require("../middlewares/validate.middleware");
const {
  authenticate,
  requireAdmin,
} = require("../middlewares/auth.middleware");
const {
  crearOTSchema,
  editarOTSchema,
  cambiarEstadoSchema,
  registrarPagoSchema,
} = require("../schemas/ot.schema");
const { uploadImagen } = require("../middlewares/upload.middleware");
const { auditar } = require("../middlewares/audit.middleware");
const mpTaller = require("../controllers/mp-taller.controller");

const router = Router();

// Todas las rutas de O.T. requieren token de mecánico o admin del taller
router.use(authenticate);

router.post("/", validate(crearOTSchema), auditar("CREAR", "orden", {
  detalle: (req) => ({ vehiculo_id: req.body?.vehiculo_id }),
}), (req, res, next) =>
  controller.crear(req, res, next),
);

router.patch("/:id", validate(editarOTSchema), auditar("EDITAR", "orden", {
  detalle: (req) => ({ campos: Object.keys(req.body || {}) }),
}), (req, res, next) =>
  controller.editar(req, res, next),
);

router.get("/:id", (req, res, next) => controller.obtenerPorId(req, res, next));

router.patch("/:id/estado", validate(cambiarEstadoSchema), auditar("CAMBIAR_ESTADO", "orden", {
  detalle: (req) => ({ estado: req.body?.estado }),
}), (req, res, next) =>
  controller.cambiarEstado(req, res, next),
);

router.post(
  "/:id/pagos",
  requireAdmin,
  validate(registrarPagoSchema),
  auditar("REGISTRAR_COBRO", "orden", {
    detalle: (req) => ({
      monto: req.body?.monto,
      metodo: req.body?.metodo_pago ?? req.body?.metodo,
    }),
  }),
  (req, res, next) =>
    controller.registrarCobro(req, res, next),
);

// Link de seguimiento para compartir con el cliente (se crea la primera vez que se pide)
router.post("/:id/link-publico", auditar("GENERAR_LINK_PUBLICO", "orden"), (req, res, next) =>
  controller.obtenerLinkPublico(req, res, next),
);

// Regenerar o anular el link invalida el que ya se le mandó al cliente: solo administradores.
router.post(
  "/:id/link-publico/regenerar",
  requireAdmin,
  auditar("REGENERAR_LINK_PUBLICO", "orden"),
  (req, res, next) => controller.regenerarLinkPublico(req, res, next),
);

router.delete(
  "/:id/link-publico",
  requireAdmin,
  auditar("REVOCAR_LINK_PUBLICO", "orden"),
  (req, res, next) => controller.revocarLinkPublico(req, res, next),
);

router.get("/", (req, res, next) => controller.listar(req, res, next));

router.post("/:id/fotos", uploadImagen.array("fotos", 10), auditar("AGREGAR_FOTOS", "orden"), (req, res, next) =>
  controller.agregarFotos(req, res, next),
);

router.get("/:id/cobro-mp", requireAdmin, mpTaller.estadoOrden);
router.post("/:id/cobro-mp", requireAdmin, auditar("CREAR_LINK_COBRO", "orden", {
  detalle: (req, body) => ({ monto: body?.data?.monto }),
}), mpTaller.crearLink);
router.post("/:id/facturar-arca", requireAdmin, auditar("EMITIR_COMPROBANTE", "orden"), (req, res, next) =>
  controller.facturarArca(req, res, next),
);

module.exports = router;
