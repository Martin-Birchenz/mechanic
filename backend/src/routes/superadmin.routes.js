const { Router } = require("express");
const superAdminController = require("../controllers/superadmin.controller");
const tramitesController = require("../controllers/tramites.controller");
const {
  authenticate,
  authorizeRoles,
} = require("../middlewares/auth.middleware");
const abonoController = require("../controllers/abono.controller");
const { auditar } = require("../middlewares/audit.middleware");
const auditService = require("../services/audit.service");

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
router.put("/talleres/:id/pagina", auditar("EDITAR", "pagina_publica", { entidadId: (req) => req.params.id, detalle: (req) => ({ pagina: req.body?.pagina }) }), (req, res, next) =>
  superAdminController.elegirPagina(req, res, next),
);
router.post("/talleres/:id/demo", auditar("CREAR", "demo_taller", { entidadId: (req) => req.params.id }), (req, res, next) =>
  superAdminController.cargarDemo(req, res, next),
);
router.delete("/talleres/:id/demo", auditar("ELIMINAR", "demo_taller", { entidadId: (req) => req.params.id }), (req, res, next) =>
  superAdminController.borrarDemo(req, res, next),
);
router.delete("/talleres/:id", auditar("ELIMINAR", "taller", { entidadId: (req) => req.params.id, detalle: (req) => ({ nombre: req.body?.confirmar }) }), (req, res, next) =>
  superAdminController.eliminarTaller(req, res, next),
);
router.patch("/talleres/:id", auditar("ACTIVAR_DESACTIVAR", "taller", { detalle: (req) => ({ activo: req.body?.activo, tiene_portal_publico: req.body?.tiene_portal_publico }) }), (req, res, next) =>
  superAdminController.toggleTaller(req, res, next),
);

router.get("/tramites", (req, res, next) => tramitesController.listarTodos(req, res, next));
router.put("/tramites/:tallerId/:tipo", auditar("CAMBIAR_ESTADO", "tramite", {
  detalle: (req) => ({ tallerId: req.params.tallerId, tipo: req.params.tipo, estado: req.body?.estado }),
  entidadId: (req) => req.params.tipo,
}), (req, res, next) => tramitesController.cambiarEstado(req, res, next));

router.get("/abonos", (req, res, next) => abonoController.listar(req, res, next));
router.put("/abonos/:tallerId", auditar("EDITAR", "abono", { entidadId: (req) => req.params.tallerId }), (req, res, next) => abonoController.guardar(req, res, next));
router.get("/abonos/:tallerId/pagos", (req, res, next) => abonoController.pagos(req, res, next));
router.post("/abonos/:tallerId/pagos", auditar("CREAR", "pago_abono", {
  detalle: (req) => ({ monto: req.body?.monto, meses: req.body?.meses }),
  entidadId: (req) => req.params.tallerId,
}), (req, res, next) => abonoController.registrarPago(req, res, next));

router.get("/auditoria", async (req, res, next) => {
  try {
    res.json({ status: "success", data: await auditService.listarTodos(req.query) });
  } catch (e) {
    next(e);
  }
});

router.post("/arca/probar", (req, res, next) => tramitesController.probarArca(req, res, next));

module.exports = router;
