const { Router } = require("express");
const gestionController = require("../controllers/gestion.controller");
const paqueteController = require("../controllers/paquete.controller");
const ctaCteController = require("../controllers/cuenta-corriente.controller");
const listaPreciosController = require("../controllers/lista-precios.controller");
const stockImportController = require("../controllers/stock-import.controller");
const contactosImport = require("../controllers/contactos-import.controller");
const {
  authenticate,
  requireAdmin,
} = require("../middlewares/auth.middleware");
const { uploadImagen } = require("../middlewares/upload.middleware");
const { auditar } = require("../middlewares/audit.middleware");
const novedadesController = require("../controllers/novedades.controller");
const tramitesController = require("../controllers/tramites.controller");
const comprobantesController = require("../controllers/comprobantes.controller");
const solicitudesWa = require("../controllers/solicitudes-whatsapp.controller");
const gastosFijos = require("../controllers/gastos-fijos.controller");
const empleados = require("../controllers/empleados.controller");
const estadisticas = require("../controllers/estadisticas.controller");
const revisionDatos = require("../controllers/revision-datos.controller");

const { asistenteLimiter } = require("../middlewares/rateLimit.middleware");
const asistente = require("../services/asistente.service");

const router = Router();
router.use(authenticate);

// Asistente de consultas del panel (solo lectura)
router.post("/asistente", requireAdmin, asistenteLimiter, async (req, res, next) => {
  try {
    const [[t]] = await require("../config/db").query("SELECT nombre FROM talleres WHERE id = ?", [req.tallerId]);
    const data = await asistente.responder({
      mensaje: req.body?.mensaje,
      historial: req.body?.historial,
      tallerId: req.tallerId,
      tallerNombre: t?.nombre,
    });
    return res.status(200).json({ status: "success", data });
  } catch (error) {
    next(error);
  }
});

// Egresos y Métricas
router.get("/usuarios", requireAdmin, (req, res, next) => require("../controllers/usuarios.controller").listar(req, res, next));
router.patch("/usuarios/:id", requireAdmin, auditar("ACTUALIZAR", "usuario", {
  detalle: (req) => ({ campos: Object.keys(req.body || {}).filter((k) => k !== "password") , cambio_clave: Boolean(req.body?.password) }),
  entidadId: (req) => req.params.id,
}), (req, res, next) => require("../controllers/usuarios.controller").actualizar(req, res, next));

router.get("/avisos", (req, res, next) => require("../controllers/avisos.controller").listar(req, res, next));
router.get("/papelera", requireAdmin, (req, res, next) => require("../controllers/papelera.controller").listar(req, res, next));
router.post("/papelera/:id/restaurar", requireAdmin, auditar("RESTAURAR", "papelera", { entidadId: (req) => req.params.id }), (req, res, next) => require("../controllers/papelera.controller").restaurar(req, res, next));
router.delete("/papelera/:id", requireAdmin, auditar("ELIMINAR", "papelera", { entidadId: (req) => req.params.id }), (req, res, next) => require("../controllers/papelera.controller").vaciarUno(req, res, next));

router.post("/mi-abono/pagar", requireAdmin, auditar("INICIAR_PAGO", "abono"), (req, res, next) => require("../controllers/abono-mp.controller").pagar(req, res, next));
router.get("/mi-abono/pagos", requireAdmin, (req, res, next) => require("../controllers/abono.controller").misPagos(req, res, next));
router.get("/mi-abono", requireAdmin, (req, res, next) => require("../controllers/abono.controller").miAbono(req, res, next));

router.get("/egresos", requireAdmin, (req, res, next) =>
  gestionController.listarEgresos(req, res, next),
);
router.post("/egresos", requireAdmin, auditar("CREAR", "egreso", {
  detalle: (req) => ({ monto: req.body?.monto, concepto: req.body?.concepto }),
}), (req, res, next) =>
  gestionController.crearEgreso(req, res, next),
);
router.delete("/egresos/:id", requireAdmin, auditar("ELIMINAR", "egreso"), (req, res, next) =>
  gestionController.eliminarEgreso(req, res, next),
);
router.get("/metricas", requireAdmin, (req, res, next) =>
  gestionController.metricasMensuales(req, res, next),
);

// Stock de Repuestos
router.get("/stock", (req, res, next) =>
  gestionController.listarStock(req, res, next),
);
router.get("/stock/codigos-repetidos", requireAdmin, (req, res, next) =>
  gestionController.codigosRepetidos(req, res, next),
);
// Paquetes de servicio (mano de obra + repuestos que se agregan juntos)
router.get("/paquetes", (req, res, next) => paqueteController.listar(req, res, next));
router.post("/paquetes", requireAdmin, auditar("CREAR", "paquete_servicio", {
  detalle: (req) => ({ nombre: req.body?.nombre }),
}), (req, res, next) => paqueteController.guardar(req, res, next));
router.put("/paquetes/:id", requireAdmin, auditar("AJUSTAR", "paquete_servicio", {
  detalle: (req) => ({ id: req.params.id, nombre: req.body?.nombre }),
}), (req, res, next) => paqueteController.guardar(req, res, next));
router.delete("/paquetes/:id", requireAdmin, auditar("ELIMINAR", "paquete_servicio"), (req, res, next) =>
  paqueteController.eliminar(req, res, next),
);
router.post("/clientes/importar", requireAdmin, (req, res, next) => contactosImport.importarClientes(req, res, next));
router.post("/proveedores/importar", requireAdmin, (req, res, next) => contactosImport.importarProveedores(req, res, next));
router.post("/importar/fin", requireAdmin, auditar("CREAR", "datos_importados", {
  detalle: (req) => ({ que: req.body?.que, resumen: req.body?.resumen }),
}), (req, res, next) => contactosImport.fin(req, res, next));
router.post("/stock/importar", requireAdmin, (req, res, next) => stockImportController.importar(req, res, next));
router.post("/stock/importar/fin", requireAdmin, auditar("CREAR", "stock_importado", {
  detalle: (req) => ({ creados: req.body?.creados, actualizados: req.body?.actualizados, campos: req.body?.campos }),
}), (req, res, next) => stockImportController.importarFin(req, res, next));
router.post("/stock/ajuste-porcentaje", requireAdmin, auditar("AJUSTAR", "precios", {
  detalle: (req) => ({ tipo: req.body?.tipo, porcentaje: req.body?.porcentaje }),
}), (req, res, next) =>
  gestionController.ajustarPreciosPorcentaje(req, res, next),
);
router.post("/stock", requireAdmin, uploadImagen.single("foto"), auditar("CREAR", "repuesto", {
  detalle: (req) => ({ nombre: req.body?.nombre, stock: req.body?.stock_actual ?? req.body?.stock }),
}), (req, res, next) =>
  gestionController.crearRepuesto(req, res, next),
);
router.patch("/stock/:id", requireAdmin, uploadImagen.single("foto"), auditar("AJUSTAR", "repuesto", {
  detalle: (req) => ({ campos: Object.keys(req.body || {}).join(", ") }),
}), (req, res, next) =>
  gestionController.ajustarStock(req, res, next),
);
router.delete("/stock/:id", requireAdmin, auditar("ELIMINAR", "repuesto"), (req, res, next) =>
  gestionController.eliminarRepuesto(req, res, next),
);

// Proveedores, Compras y Ventas de Mostrador
router.get("/proveedores", requireAdmin, (req, res, next) =>
  gestionController.listarProveedores(req, res, next),
);
router.post("/proveedores", requireAdmin, auditar("CREAR", "proveedor", {
  detalle: (req) => ({ nombre: req.body?.nombre }),
}), (req, res, next) =>
  gestionController.crearProveedor(req, res, next),
);
router.patch("/proveedores/:id", requireAdmin, auditar("ACTUALIZAR", "proveedor", {
  detalle: (req) => ({ proveedor_id: req.params.id, nombre: req.body?.nombre }),
}), (req, res, next) =>
  gestionController.editarProveedor(req, res, next),
);
router.post("/proveedores/:id/pagos", requireAdmin, auditar("CREAR", "pago_proveedor", {
  detalle: (req) => ({ proveedor_id: req.params.id, monto: req.body?.monto }),
}), (req, res, next) =>
  gestionController.pagarProveedor(req, res, next),
);
router.get("/compras", requireAdmin, (req, res, next) =>
  gestionController.listarCompras(req, res, next),
);
router.post("/compras", requireAdmin, auditar("CREAR", "compra", {
  detalle: (req) => ({ descripcion: req.body?.descripcion, proveedor_id: req.body?.proveedor_id }),
}), (req, res, next) =>
  gestionController.crearCompra(req, res, next),
);
router.get("/ventas-mostrador", requireAdmin, (req, res, next) =>
  gestionController.listarVentasMostrador(req, res, next),
);
router.post("/ventas-mostrador/:id/facturar-arca", requireAdmin, auditar("EMITIR_COMPROBANTE", "venta_mostrador"), (req, res, next) =>
  gestionController.facturarVentaMostrador(req, res, next),
);
router.post("/ventas-mostrador", requireAdmin, auditar("CREAR", "venta_mostrador", {
  detalle: (req, body) => ({ total: body?.data?.total }),
}), (req, res, next) =>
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
// Se guardan solo los NOMBRES de los campos tocados, nunca sus valores (hay claves de ARCA).
router.put("/mi-taller", requireAdmin, uploadImagen.single("logo"), auditar("ACTUALIZAR", "taller", {
  entidadId: (req) => req.tallerId,
  detalle: (req) => ({ campos: Object.keys(req.body || {}).join(", ") }),
}), (req, res, next) =>
  gestionController.actualizarMiTaller(req, res, next),
);

// Novedades (imágenes de promos y avisos) que se muestran en la página pública del taller
router.get("/revision-datos", requireAdmin, (req, res, next) => revisionDatos.resumen(req, res, next));
router.get("/estadisticas", requireAdmin, (req, res, next) => estadisticas.resumen(req, res, next));
// Empleados, adelantos y liquidación de sueldos (solo ADMIN)
router.get("/empleados", requireAdmin, (req, res, next) => empleados.listar(req, res, next));
router.post("/empleados", requireAdmin, auditar("CREAR", "empleado", {
  detalle: (req) => ({ nombre: req.body?.nombre, modalidad: req.body?.modalidad }),
}), (req, res, next) => empleados.crear(req, res, next));
router.patch("/empleados/:id", requireAdmin, auditar("ACTUALIZAR", "empleado"), (req, res, next) => empleados.actualizar(req, res, next));
router.get("/empleados/:id/movimientos", requireAdmin, (req, res, next) => empleados.movimientos(req, res, next));
router.post("/empleados/:id/movimientos", requireAdmin, auditar("CREAR", "movimiento_empleado", {
  detalle: (req) => ({ tipo: req.body?.tipo, monto: req.body?.monto }),
}), (req, res, next) => empleados.crearMovimiento(req, res, next));
router.delete("/empleados/:id/movimientos/:mid", requireAdmin, auditar("ELIMINAR", "movimiento_empleado"), (req, res, next) => empleados.borrarMovimiento(req, res, next));
router.get("/empleados/:id/liquidacion", requireAdmin, (req, res, next) => empleados.verLiquidacion(req, res, next));
router.post("/empleados/:id/liquidacion", requireAdmin, auditar("LIQUIDAR", "sueldo", {
  detalle: (req) => ({ periodo: req.body?.periodo }),
}), (req, res, next) => empleados.liquidar(req, res, next));
router.patch("/ordenes/:id/mecanico", requireAdmin, auditar("ACTUALIZAR", "orden_mecanico", {
  detalle: (req) => ({ empleado_id: req.body?.empleado_id }),
}), (req, res, next) => empleados.asignarMecanico(req, res, next));

router.get("/gastos-fijos", requireAdmin, (req, res, next) => gastosFijos.listar(req, res, next));
router.post("/gastos-fijos", requireAdmin, auditar("CREAR", "gasto_fijo", {
  detalle: (req) => ({ concepto: req.body?.concepto, monto: req.body?.monto_mensual }),
}), (req, res, next) => gastosFijos.crear(req, res, next));
router.patch("/gastos-fijos/:id", requireAdmin, auditar("ACTUALIZAR", "gasto_fijo", {
  detalle: (req) => ({ campos: Object.keys(req.body || {}).join(", ") }),
}), (req, res, next) => gastosFijos.actualizar(req, res, next));
router.delete("/gastos-fijos/:id", requireAdmin, auditar("ELIMINAR", "gasto_fijo"), (req, res, next) => gastosFijos.eliminar(req, res, next));
const mpTaller = require("../controllers/mp-taller.controller");
router.get("/mercadopago", requireAdmin, mpTaller.estado);
router.post("/mercadopago/conectar", requireAdmin, auditar("CONECTAR", "mercadopago"), mpTaller.conectar);
router.delete("/mercadopago", requireAdmin, auditar("DESCONECTAR", "mercadopago"), mpTaller.desconectar);
router.get("/comprobantes", requireAdmin, (req, res, next) => comprobantesController.listar(req, res, next));
router.post("/comprobantes/:id/nota-credito", requireAdmin, auditar("ANULAR", "factura", {
  detalle: (req, body) => ({ factura: body?.data?.anula, nota_credito: body?.data?.numero, total: body?.data?.importe_total }),
}), (req, res, next) => comprobantesController.notaCredito(req, res, next));
router.get("/comprobantes/:id/pdf", requireAdmin, (req, res, next) => comprobantesController.descargarPdf(req, res, next));
router.get("/solicitudes-whatsapp/pendientes", (req, res, next) => solicitudesWa.pendientes(req, res, next));
router.get("/solicitudes-whatsapp", (req, res, next) => solicitudesWa.listar(req, res, next));
router.patch("/solicitudes-whatsapp/:id", auditar("CAMBIAR_ESTADO", "solicitud_whatsapp", {
  detalle: (req) => ({ estado: req.body?.estado }),
}), (req, res, next) => solicitudesWa.cambiarEstado(req, res, next));
router.get("/tramites", requireAdmin, (req, res, next) => tramitesController.listar(req, res, next));
router.put("/tramites/:tipo", requireAdmin, auditar("ACTUALIZAR", "tramite", {
  detalle: (req) => ({ tipo: req.params.tipo }),
  entidadId: (req) => req.params.tipo,
}), (req, res, next) => tramitesController.guardar(req, res, next));
router.post("/tramites/FACTURACION/activar", requireAdmin, auditar("ACTIVAR", "facturacion"), (req, res, next) => tramitesController.activarFacturacion(req, res, next));
router.get("/novedades", requireAdmin, (req, res, next) => novedadesController.listar(req, res, next));
router.post("/novedades", requireAdmin, uploadImagen.single("imagen"), auditar("CREAR", "novedad", {
  detalle: (req) => ({ titulo: req.body?.titulo }),
}), (req, res, next) => novedadesController.crear(req, res, next));
router.delete("/novedades/:id", requireAdmin, auditar("ELIMINAR", "novedad", {
  entidadId: (req) => req.params.id,
}), (req, res, next) => novedadesController.eliminar(req, res, next));

router.get("/clientes-lista", async (req, res, next) => {
  try {
    const [rows] = await require("../config/db").query(
      `SELECT id, nombre_completo, telefono, email
         FROM clientes
        WHERE taller_id = ? AND deleted_at IS NULL
        ORDER BY nombre_completo`,
      [req.tallerId],
    );
    res.status(200).json({ status: "success", data: rows });
  } catch (error) {
    next(error);
  }
});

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

// Lista de precios de proveedores y vínculo con el stock (solo administradores)
router.get("/lista-precios", requireAdmin, (req, res, next) => listaPreciosController.listar(req, res, next));
router.get("/lista-precios/comparar", requireAdmin, (req, res, next) => listaPreciosController.comparar(req, res, next));
router.get("/lista-precios/resumen", requireAdmin, (req, res, next) => listaPreciosController.resumen(req, res, next));
router.post("/lista-precios/importar", requireAdmin, (req, res, next) => listaPreciosController.importar(req, res, next));
router.post("/lista-precios/importar/fin", requireAdmin, auditar("CREAR", "lista_precios_importada", {
  detalle: (req) => ({ proveedor: req.body?.proveedor, lineas: req.body?.total }),
}), (req, res, next) => listaPreciosController.importarFin(req, res, next));
router.get("/lista-precios/sugerencias", requireAdmin, (req, res, next) => listaPreciosController.sugerencias(req, res, next));
router.post("/lista-precios/vincular", requireAdmin, auditar("ACTUALIZAR", "lista_precios_vinculo"), (req, res, next) =>
  listaPreciosController.vincular(req, res, next),
);
router.post("/lista-precios/asignar-proveedor", requireAdmin, auditar("ACTUALIZAR", "lista_precios_proveedor", {
  detalle: (req) => ({ proveedor_id: req.body?.proveedor_id, marca: req.body?.marca, iva_incluido: req.body?.iva_incluido }),
}), (req, res, next) => listaPreciosController.asignarProveedor(req, res, next));
router.delete("/lista-precios/vinculo/:stockId", requireAdmin, auditar("ELIMINAR", "lista_precios_vinculo"), (req, res, next) =>
  listaPreciosController.desvincular(req, res, next),
);
router.post("/lista-precios/aplicar-costos", requireAdmin, auditar("ACTUALIZAR", "costos_desde_lista", {
  detalle: (req) => ({ iva: req.body?.iva, cantidad: req.body?.stock_item_ids?.length ?? "todos" }),
}), (req, res, next) => listaPreciosController.aplicarCostos(req, res, next));

// Cuenta corriente y transferencias entre billeteras (solo administradores)
router.get("/cuenta-corriente", requireAdmin, (req, res, next) => ctaCteController.listar(req, res, next));
router.post("/cuenta-corriente", requireAdmin, auditar("CREAR", "cuenta_corriente", {
  detalle: (req) => ({ entidad: req.body?.entidad, tipo: req.body?.tipo, monto: req.body?.monto }),
}), (req, res, next) => ctaCteController.crear(req, res, next));
router.post("/cuenta-corriente/importar", requireAdmin, auditar("CREAR", "cuenta_corriente_import"), (req, res, next) =>
  ctaCteController.importar(req, res, next),
);
router.delete("/cuenta-corriente/:id", requireAdmin, auditar("ELIMINAR", "cuenta_corriente"), (req, res, next) =>
  ctaCteController.eliminar(req, res, next),
);
router.get("/transferencias", requireAdmin, (req, res, next) => ctaCteController.listarTransferencias(req, res, next));
router.post("/transferencias", requireAdmin, auditar("CREAR", "transferencia_caja", {
  detalle: (req) => ({ origen: req.body?.origen, destino: req.body?.destino, monto: req.body?.monto }),
}), (req, res, next) => ctaCteController.crearTransferencia(req, res, next));
router.delete("/transferencias/:id", requireAdmin, auditar("ELIMINAR", "transferencia_caja"), (req, res, next) =>
  ctaCteController.eliminarTransferencia(req, res, next),
);

router.get("/pagos", requireAdmin, (req, res, next) =>
  gestionController.listarPagosPorFecha(req, res, next),
);

module.exports = router;
