const { Router } = require("express");
const superAdminController = require("../controllers/superadmin.controller");
const {
  authenticate,
  authorizeRoles,
} = require("../middlewares/auth.middleware");
const { auditar } = require("../middlewares/audit.middleware");

const router = Router();

router.use(authenticate, authorizeRoles("SUPERADMIN"));

router.get("/talleres", (req, res, next) =>
  superAdminController.listarTalleres(req, res, next),
);
router.post("/talleres", auditar("CREAR", "taller", {
  detalle: (req) => ({ nombre: req.body?.nombre }),
}), (req, res, next) =>
  superAdminController.crearTallerConAdmin(req, res, next),
);
router.patch("/talleres/:id", auditar("ACTIVAR_DESACTIVAR", "taller"), (req, res, next) =>
  superAdminController.toggleTaller(req, res, next),
);

module.exports = router;
