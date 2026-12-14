const { Router } = require("express");
const superAdminController = require("../controllers/superadmin.controller");
const tramitesController = require("../controllers/tramites.controller");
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

router.get("/tramites", (req, res, next) => tramitesController.listarTodos(req, res, next));
router.put("/tramites/:tallerId/:tipo", auditar("CAMBIAR_ESTADO", "tramite", {
  detalle: (req) => ({ tallerId: req.params.tallerId, tipo: req.params.tipo, estado: req.body?.estado }),
  entidadId: (req) => req.params.tipo,
}), (req, res, next) => tramitesController.cambiarEstado(req, res, next));

router.post("/arca/probar", (req, res, next) => tramitesController.probarArca(req, res, next));

module.exports = router;
