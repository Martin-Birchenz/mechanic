// Estadísticas del taller para un mes: trabajos, ventas, ganancia, formas de pago, tiempos y mejores clientes.
// Definiciones (iguales a las que se muestran en pantalla):
//   Vendido        = total de las órdenes ingresadas en el mes + ventas de mostrador del mes.
//   Costo de mercadería = costo de los repuestos usados en esas órdenes y vendidos en mostrador.
//   Ganancia bruta = Vendido − costo de mercadería.
//   Ganancia neta  = Ganancia bruta − gastos de caja del mes − gastos fijos mensuales.
const pool = require("../config/db");
const { hoyAR, enAR } = require("../utils/fechas");

const sinTabla = (e) => e?.code === "ER_NO_SUCH_TABLE";
const n = (v) => Number(v || 0);
const r2 = (v) => Math.round(n(v) * 100) / 100;

async function opcional(fn, valorSiNoHay) {
  try {
    return await fn();
  } catch (e) {
    if (sinTabla(e)) return valorSiNoHay;
    throw e;
  }
}

async function resumen(req, res, next) {
  try {
    const mesPedido = String(req.query.mes || "");
    const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(mesPedido) ? mesPedido : hoyAR().slice(0, 7);
    const t = req.tallerId;

    const [porDia] = await pool.query(
      `SELECT DATE_FORMAT(fecha_ingreso, '%Y-%m-%d') AS dia, COUNT(*) AS trabajos, COALESCE(SUM(total_final), 0) AS vendido
         FROM ordenes_trabajo
        WHERE taller_id = ? AND deleted_at IS NULL AND DATE_FORMAT(fecha_ingreso, '%Y-%m') = ?
        GROUP BY DATE_FORMAT(fecha_ingreso, '%Y-%m-%d') ORDER BY dia`,
      [t, mes],
    );
    const [[ord]] = await pool.query(
      `SELECT COUNT(*) AS trabajos, COALESCE(SUM(total_final), 0) AS vendido,
              COALESCE(SUM(total_mano_obra), 0) AS mano_obra, COALESCE(SUM(total_repuestos), 0) AS repuestos
         FROM ordenes_trabajo
        WHERE taller_id = ? AND deleted_at IS NULL AND DATE_FORMAT(fecha_ingreso, '%Y-%m') = ?`,
      [t, mes],
    );
    const [[costoOT]] = await pool.query(
      `SELECT COALESCE(SUM(r.cantidad * r.costo_unitario), 0) AS costo
         FROM ot_repuestos r JOIN ordenes_trabajo o ON o.id = r.orden_id
        WHERE o.taller_id = ? AND o.deleted_at IS NULL AND DATE_FORMAT(o.fecha_ingreso, '%Y-%m') = ?`,
      [t, mes],
    );
    const mostrador = await opcional(async () => {
      const [[v]] = await pool.query(
        `SELECT COALESCE(SUM(total), 0) AS vendido, COUNT(*) AS cant
           FROM ventas_mostrador WHERE taller_id = ? AND DATE_FORMAT(fecha, '%Y-%m') = ?`,
        [t, mes],
      );
      const [[c]] = await pool.query(
        `SELECT COALESCE(SUM(v.cantidad * s.precio_costo), 0) AS costo
           FROM ventas_mostrador v JOIN repuestos_stock s ON s.id = v.stock_item_id AND s.taller_id = v.taller_id
          WHERE v.taller_id = ? AND DATE_FORMAT(v.fecha, '%Y-%m') = ?`,
        [t, mes],
      );
      return { vendido: n(v.vendido), cant: n(v.cant), costo: n(c.costo) };
    }, { vendido: 0, cant: 0, costo: 0 });

    const [pagosMetodo] = await pool.query(
      `SELECT p.metodo_pago AS metodo, COALESCE(SUM(p.monto), 0) AS total, COUNT(*) AS cant
         FROM pagos p JOIN ordenes_trabajo o ON o.id = p.orden_id
        WHERE o.taller_id = ? AND p.deleted_at IS NULL AND DATE_FORMAT(${enAR("p.created_at")}, '%Y-%m') = ?
        GROUP BY p.metodo_pago`,
      [t, mes],
    );
    const mostradorMetodo = await opcional(async () => {
      const [f] = await pool.query(
        `SELECT metodo_pago AS metodo, COALESCE(SUM(total), 0) AS total, COUNT(*) AS cant
           FROM ventas_mostrador WHERE taller_id = ? AND condicion = 'CONTADO' AND DATE_FORMAT(fecha, '%Y-%m') = ?
          GROUP BY metodo_pago`,
        [t, mes],
      );
      return f;
    }, []);
    const acumulado = new Map();
    for (const f of [...pagosMetodo, ...mostradorMetodo]) {
      const k = String(f.metodo || "OTRO").toUpperCase();
      const a = acumulado.get(k) || { metodo: k, total: 0, cant: 0 };
      a.total += n(f.total);
      a.cant += n(f.cant);
      acumulado.set(k, a);
    }
    const cobrado = [...acumulado.values()].reduce((a, f) => a + f.total, 0);
    const formasPago = [...acumulado.values()]
      .map((f) => ({ metodo: f.metodo, total: r2(f.total), cant: f.cant, porcentaje: cobrado > 0 ? Math.round((f.total / cobrado) * 1000) / 10 : 0 }))
      .sort((a, b) => b.total - a.total);

    const [[egr]] = await pool.query(
      `SELECT COALESCE(SUM(monto), 0) AS total FROM egresos_caja WHERE taller_id = ? AND DATE_FORMAT(fecha, '%Y-%m') = ?`,
      [t, mes],
    );
    const fijos = await opcional(async () => {
      const [[f]] = await pool.query("SELECT COALESCE(SUM(monto_mensual), 0) AS total FROM gastos_fijos WHERE taller_id = ? AND activo = 1", [t]);
      return n(f.total);
    }, 0);

    const [[tiempo]] = await pool.query(
      `SELECT COUNT(*) AS cant, AVG(TIMESTAMPDIFF(MINUTE, fecha_ingreso, fecha_entrega)) AS minutos
         FROM ordenes_trabajo
        WHERE taller_id = ? AND deleted_at IS NULL AND fecha_entrega IS NOT NULL
          AND DATE_FORMAT(fecha_entrega, '%Y-%m') = ?`,
      [t, mes],
    );

    const [meses] = await pool.query(
      `SELECT DATE_FORMAT(fecha_ingreso, '%Y-%m') AS mes, COUNT(*) AS trabajos, COALESCE(SUM(total_final), 0) AS vendido
         FROM ordenes_trabajo
        WHERE taller_id = ? AND deleted_at IS NULL
          AND fecha_ingreso >= DATE_SUB(STR_TO_DATE(CONCAT(?, '-01'), '%Y-%m-%d'), INTERVAL 5 MONTH)
          AND fecha_ingreso < DATE_ADD(STR_TO_DATE(CONCAT(?, '-01'), '%Y-%m-%d'), INTERVAL 1 MONTH)
        GROUP BY DATE_FORMAT(fecha_ingreso, '%Y-%m') ORDER BY mes`,
      [t, mes, mes],
    );

    const [clientes] = await pool.query(
      `SELECT c.id, c.nombre_completo AS nombre, c.telefono, COUNT(o.id) AS ordenes,
              COALESCE(SUM(o.total_final), 0) AS gastado, MAX(o.fecha_ingreso) AS ultima_visita
         FROM ordenes_trabajo o
         JOIN vehiculos v ON v.id = o.vehiculo_id
         JOIN clientes c ON c.id = v.cliente_id
        WHERE o.taller_id = ? AND o.deleted_at IS NULL AND o.fecha_ingreso >= DATE_SUB(NOW(), INTERVAL 12 MONTH)
        GROUP BY c.id, c.nombre_completo, c.telefono
        ORDER BY gastado DESC LIMIT 10`,
      [t],
    );

    const vendido = n(ord.vendido) + mostrador.vendido;
    const costoMercaderia = n(costoOT.costo) + mostrador.costo;
    const gananciaBruta = vendido - costoMercaderia;
    const gastosCaja = n(egr.total);
    const gananciaNeta = gananciaBruta - gastosCaja - fijos;
    const trabajos = n(ord.trabajos);

    res.json({
      status: "success",
      data: {
        mes,
        trabajos,
        ventas_mostrador: mostrador.cant,
        vendido: r2(vendido),
        vendido_mano_obra: r2(ord.mano_obra),
        vendido_repuestos_y_mostrador: r2(n(ord.repuestos) + mostrador.vendido),
        costo_mercaderia: r2(costoMercaderia),
        ganancia_bruta: r2(gananciaBruta),
        gastos_caja: r2(gastosCaja),
        gastos_fijos: r2(fijos),
        ganancia_neta: r2(gananciaNeta),
        cobrado: r2(cobrado),
        costo_fijo_por_trabajo: trabajos > 0 ? r2(fijos / trabajos) : null,
        ganancia_neta_por_trabajo: trabajos > 0 ? r2(gananciaNeta / trabajos) : null,
        tiempo_promedio_horas: n(tiempo.cant) > 0 ? Math.round((n(tiempo.minutos) / 60) * 10) / 10 : null,
        trabajos_entregados: n(tiempo.cant),
        por_dia: porDia.map((d) => ({ dia: d.dia, trabajos: n(d.trabajos), vendido: r2(d.vendido) })),
        por_mes: meses.map((m) => ({ mes: m.mes, trabajos: n(m.trabajos), vendido: r2(m.vendido) })),
        formas_pago: formasPago,
        mejores_clientes: clientes.map((c) => ({ id: c.id, nombre: c.nombre, telefono: c.telefono, ordenes: n(c.ordenes), gastado: r2(c.gastado), ultima_visita: c.ultima_visita })),
      },
    });
  } catch (e) {
    next(e);
  }
}

module.exports = { resumen };
