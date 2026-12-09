const { Router } = require("express");
const presupuestoController = require("../controllers/presupuesto.controller");
const {
  authenticate,
  requireAdmin,
} = require("../middlewares/auth.middleware");
const { auditar } = require("../middlewares/audit.middleware");

const router = Router();
router.use(authenticate);

router.get("/", (req, res, next) =>
  presupuestoController.listar(req, res, next),
);
router.post("/", auditar("CREAR", "presupuesto"), (req, res, next) =>
  presupuestoController.crear(req, res, next),
);
router.post("/:id/convertir", auditar("CONVERTIR_A_ORDEN", "presupuesto"), (req, res, next) =>
  presupuestoController.convertirAOrden(req, res, next),
);
router.patch("/:id/rechazar", auditar("RECHAZAR", "presupuesto"), (req, res, next) =>
  presupuestoController.rechazar(req, res, next),
);

// Link para que el cliente vea el presupuesto y lo acepte o rechace desde su celular.
router.post("/:id/link-publico", auditar("GENERAR_LINK_PUBLICO", "presupuesto"), (req, res, next) =>
  presupuestoController.obtenerLinkPublico(req, res, next),
);

// Regenerar o anular invalida el link que ya se mandó: solo administradores.
router.post(
  "/:id/link-publico/regenerar",
  requireAdmin,
  auditar("REGENERAR_LINK_PUBLICO", "presupuesto"),
  (req, res, next) => presupuestoController.regenerarLinkPublico(req, res, next),
);

router.delete(
  "/:id/link-publico",
  requireAdmin,
  auditar("REVOCAR_LINK_PUBLICO", "presupuesto"),
  (req, res, next) => presupuestoController.revocarLinkPublico(req, res, next),
);

module.exports = router;
