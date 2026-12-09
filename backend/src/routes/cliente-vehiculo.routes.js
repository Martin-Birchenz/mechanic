const { Router } = require("express");
const controller = require("../controllers/cliente-vehiculo.controller");
const validate = require("../middlewares/validate.middleware");
const {
  authenticate,
  requireAdmin,
} = require("../middlewares/auth.middleware");
const { uploadImagen } = require("../middlewares/upload.middleware");
const { auditar } = require("../middlewares/audit.middleware");
const {
  crearClienteVehiculoSchema,
  actualizarClienteVehiculoSchema,
} = require("../schemas/cliente-vehiculo.schema");

const router = Router();

router.use(authenticate);

// Cuenta del cliente (cobros y deuda): solo administradores.
router.get("/cliente/:clienteId/cuenta", requireAdmin, (req, res, next) =>
  controller.obtenerCuenta(req, res, next),
);

router.get("/patente/:patente", (req, res, next) =>
  controller.obtenerPorPatente(req, res, next),
);

// Link público de la libreta de historial del vehículo (se crea la primera vez que se pide)
router.post("/:id/link-historial", auditar("GENERAR_LINK_PUBLICO", "vehiculo"), (req, res, next) =>
  controller.obtenerLinkHistorial(req, res, next),
);

// Regenerar o anular el link invalida el que ya se le mandó al cliente: solo administradores.
router.post(
  "/:id/link-historial/regenerar",
  requireAdmin,
  auditar("REGENERAR_LINK_PUBLICO", "vehiculo"),
  (req, res, next) => controller.regenerarLinkHistorial(req, res, next),
);

router.delete(
  "/:id/link-historial",
  requireAdmin,
  auditar("REVOCAR_LINK_PUBLICO", "vehiculo"),
  (req, res, next) => controller.revocarLinkHistorial(req, res, next),
);

router.post(
  "/",
  uploadImagen.single("foto"),
  validate(crearClienteVehiculoSchema),
  auditar("CREAR", "cliente_vehiculo", {
    detalle: (req) => ({ patente: req.body?.patente }),
  }),
  (req, res, next) => controller.registrar(req, res, next),
);

router.patch(
  "/:id",
  uploadImagen.single("foto"),
  validate(actualizarClienteVehiculoSchema),
  auditar("ACTUALIZAR", "vehiculo", {
    detalle: (req) => ({ campos: Object.keys(req.body || {}).join(", ") }),
  }),
  (req, res, next) => controller.actualizar(req, res, next),
);

module.exports = router;
