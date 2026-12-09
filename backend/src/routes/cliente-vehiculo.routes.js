const { Router } = require("express");
const controller = require("../controllers/cliente-vehiculo.controller");
const validate = require("../middlewares/validate.middleware");
const { authenticate } = require("../middlewares/auth.middleware");
const { uploadImagen } = require("../middlewares/upload.middleware");
const {
  crearClienteVehiculoSchema,
  actualizarClienteVehiculoSchema,
} = require("../schemas/cliente-vehiculo.schema");

const router = Router();

router.use(authenticate);

router.get("/patente/:patente", (req, res, next) =>
  controller.obtenerPorPatente(req, res, next),
);

// Link público de la libreta de historial del vehículo (se crea la primera vez que se pide)
router.post("/:id/link-historial", (req, res, next) =>
  controller.obtenerLinkHistorial(req, res, next),
);

router.post(
  "/",
  uploadImagen.single("foto"),
  validate(crearClienteVehiculoSchema),
  (req, res, next) => controller.registrar(req, res, next),
);

router.patch(
  "/:id",
  uploadImagen.single("foto"),
  validate(actualizarClienteVehiculoSchema),
  (req, res, next) => controller.actualizar(req, res, next),
);

module.exports = router;
