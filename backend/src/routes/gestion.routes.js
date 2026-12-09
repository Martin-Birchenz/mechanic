const { Router } = require("express");
const gestionController = require("../controllers/gestion.controller");
const {
  authenticate,
  requireAdmin,
} = require("../middlewares/auth.middleware");
const { uploadImagen } = require("../middlewares/upload.middleware");

const router = Router();
router.use(authenticate);

// Egresos y Métricas
router.get("/egresos", requireAdmin, (req, res, next) =>
  gestionController.listarEgresos(req, res, next),
);
router.post("/egresos", requireAdmin, (req, res, next) =>
  gestionController.crearEgreso(req, res, next),
);
router.delete("/egresos/:id", requireAdmin, (req, res, next) =>
  gestionController.eliminarEgreso(req, res, next),
);
router.get("/metricas", requireAdmin, (req, res, next) =>
  gestionController.metricasMensuales(req, res, next),
);

// Stock de Repuestos
router.get("/stock", (req, res, next) =>
  gestionController.listarStock(req, res, next),
);
router.post("/stock", requireAdmin, uploadImagen.single("foto"), (req, res, next) =>
  gestionController.crearRepuesto(req, res, next),
);
router.patch("/stock/:id", requireAdmin, uploadImagen.single("foto"), (req, res, next) =>
  gestionController.ajustarStock(req, res, next),
);
router.delete("/stock/:id", requireAdmin, (req, res, next) =>
  gestionController.eliminarRepuesto(req, res, next),
);

// Proveedores, Compras y Ventas de Mostrador
router.get("/proveedores", requireAdmin, (req, res, next) =>
  gestionController.listarProveedores(req, res, next),
);
router.post("/proveedores", requireAdmin, (req, res, next) =>
  gestionController.crearProveedor(req, res, next),
);
router.get("/compras", requireAdmin, (req, res, next) =>
  gestionController.listarCompras(req, res, next),
);
router.post("/compras", requireAdmin, (req, res, next) =>
  gestionController.crearCompra(req, res, next),
);
router.get("/ventas-mostrador", requireAdmin, (req, res, next) =>
  gestionController.listarVentasMostrador(req, res, next),
);
router.post("/ventas-mostrador", requireAdmin, (req, res, next) =>
  gestionController.crearVentaMostrador(req, res, next),
);

// Recordatorios de Service
router.get("/recordatorios", (req, res, next) =>
  gestionController.listarRecordatorios(req, res, next),
);
router.post("/recordatorios", (req, res, next) =>
  gestionController.crearRecordatorio(req, res, next),
);
router.patch("/recordatorios/:id/contactado", (req, res, next) =>
  gestionController.marcarRecordatorioContactado(req, res, next),
);

// Mi Taller
router.get("/mi-taller", (req, res, next) =>
  gestionController.obtenerMiTaller(req, res, next),
);
router.put("/mi-taller", requireAdmin, uploadImagen.single("logo"), (req, res, next) =>
  gestionController.actualizarMiTaller(req, res, next),
);

router.get("/vehiculos-lista", async (req, res, next) => {
  try {
    const [rows] = await require("../config/db").query(
      `SELECT v.id, v.patente, v.marca, v.modelo, v.kilometraje, v.foto_url,
              c.nombre_completo AS cliente_nombre, c.telefono
       FROM vehiculos v
       JOIN clientes c ON v.cliente_id = c.id
       WHERE v.taller_id = ? AND v.deleted_at IS NULL
       ORDER BY v.id DESC`,
      [req.tallerId],
    );
    res.status(200).json({ status: "success", data: rows });
  } catch (error) {
    next(error);
  }
});

router.get("/pagos", requireAdmin, (req, res, next) =>
  gestionController.listarPagosPorFecha(req, res, next),
);

module.exports = router;
