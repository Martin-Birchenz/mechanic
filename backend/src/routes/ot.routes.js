const { Router } = require("express");
const controller = require("../controllers/ot.controller");
const validate = require("../middlewares/validate.middleware");
const {
  authenticate,
  requireAdmin,
} = require("../middlewares/auth.middleware");
const {
  crearOTSchema,
  cambiarEstadoSchema,
  registrarPagoSchema,
} = require("../schemas/ot.schema");
const { uploadImagen } = require("../middlewares/upload.middleware");

const router = Router();

// Todas las rutas de O.T. requieren token de mecánico o admin del taller
router.use(authenticate);

router.post("/", validate(crearOTSchema), (req, res, next) =>
  controller.crear(req, res, next),
);

router.get("/:id", (req, res, next) => controller.obtenerPorId(req, res, next));

router.patch("/:id/estado", validate(cambiarEstadoSchema), (req, res, next) =>
  controller.cambiarEstado(req, res, next),
);

router.post(
  "/:id/pagos",
  requireAdmin,
  validate(registrarPagoSchema),
  (req, res, next) =>
    controller.registrarCobro(req, res, next),
);

// Link de seguimiento para compartir con el cliente (se crea la primera vez que se pide)
router.post("/:id/link-publico", (req, res, next) =>
  controller.obtenerLinkPublico(req, res, next),
);

router.get("/", (req, res, next) => controller.listar(req, res, next));

router.post("/:id/fotos", uploadImagen.array("fotos", 10), (req, res, next) =>
  controller.agregarFotos(req, res, next),
);

router.post("/:id/facturar-arca", requireAdmin, (req, res, next) =>
  controller.facturarArca(req, res, next),
);

module.exports = router;
