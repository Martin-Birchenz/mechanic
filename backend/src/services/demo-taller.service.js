// Datos de ejemplo para mostrar el sistema a un cliente nuevo.
// Todo lo que se crea queda anotado en demo_registros, así "borrar demo" saca exactamente eso y nada más.
const pool = require("../config/db");

const errorHttp = (msg, status = 400) => Object.assign(new Error(msg), { statusCode: status });

async function asegurarTabla(c) {
  await c.query(
    `CREATE TABLE IF NOT EXISTS demo_registros (
       id INT AUTO_INCREMENT PRIMARY KEY,
       taller_id INT NOT NULL,
       tabla VARCHAR(40) NOT NULL,
       registro_id INT NOT NULL,
       KEY idx_demo_taller (taller_id)
     )`,
  );
}

const CLIENTES = [
  { nombre: "Carlos Demo Pérez", tel: "3430000001", patente: "DEM001", marca: "Volkswagen", modelo: "Gol Trend", anio: 2015, km: 128000 },
  { nombre: "Laura Demo Gómez", tel: "3430000002", patente: "DEM002", marca: "Ford", modelo: "Focus", anio: 2018, km: 84000 },
  { nombre: "Martín Demo Sosa", tel: "3430000003", patente: "DEM003", marca: "Toyota", modelo: "Hilux", anio: 2020, km: 61000 },
  { nombre: "Ana Demo Ruiz", tel: "3430000004", patente: "DEM004", marca: "Renault", modelo: "Clio", anio: 2012, km: 152000 },
];

const ORDENES = [
  { v: 0, falla: "Cambio de aceite y filtros", estado: "ENTREGADO", mo: 18000, rep: 42000 },
  { v: 1, falla: "Ruido en el tren delantero", estado: "EN_REPARACION", mo: 35000, rep: 60000 },
  { v: 2, falla: "No arranca en frío", estado: "EN_DIAGNOSTICO", mo: 12000, rep: 0 },
  { v: 3, falla: "Service de los 150.000 km", estado: "LISTO", mo: 45000, rep: 98000 },
  { v: 0, falla: "Revisión de frenos", estado: "INGRESADO", mo: 0, rep: 0 },
];

async function cargar(tallerId) {
  const conn = await pool.getConnection();
  try {
    await asegurarTabla(conn);
    const [[ya]] = await conn.query("SELECT COUNT(*) AS n FROM demo_registros WHERE taller_id = ?", [tallerId]);
    if (Number(ya.n) > 0) throw errorHttp("Este taller ya tiene datos demo. Borralos primero si querés volver a cargarlos.", 409);

    await conn.beginTransaction();
    const anotar = async (tabla, id) => conn.query("INSERT INTO demo_registros (taller_id, tabla, registro_id) VALUES (?, ?, ?)", [tallerId, tabla, id]);

    // Clientes y vehículos
    const vehiculos = [];
    for (const c of CLIENTES) {
      const [rc] = await conn.query("INSERT INTO clientes (taller_id, nombre_completo, telefono, email) VALUES (?, ?, ?, NULL)", [tallerId, c.nombre, c.tel]);
      await anotar("clientes", rc.insertId);
      const [rv] = await conn.query(
        "INSERT INTO vehiculos (taller_id, cliente_id, patente, marca, modelo, anio, kilometraje, foto_url) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)",
        [tallerId, rc.insertId, c.patente, c.marca, c.modelo, c.anio, c.km],
      );
      await anotar("vehiculos", rv.insertId);
      vehiculos.push({ id: rv.insertId, km: c.km });
    }

    // Proveedores
    const provs = [];
    for (const [nombre, tel, rubro] of [["Lubricentro Demo Sur", "3430000101", "Lubricantes"], ["Repuestos Demo Norte", "3430000102", "Repuestos"]]) {
      const [r] = await conn.query("INSERT INTO proveedores (taller_id, nombre, telefono, rubro, saldo) VALUES (?, ?, ?, ?, 0)", [tallerId, nombre, tel, rubro]);
      await anotar("proveedores", r.insertId);
      provs.push({ id: r.insertId, nombre });
    }

    // Stock: repuestos comunes, un tambor de aceite y una garrafa de gas
    const stock = [
      ["DEMO-FIL1", "Filtro de aceite", "Mann", 12, 4, 6000, 9500, null, null],
      ["DEMO-PAS1", "Pastillas de freno delanteras", "Fras-le", 3, 4, 28000, 42000, null, null],
      ["DEMO-ACE", "Aceite 5W30 sintético (tambor)", "Motul", 150, 30, 6500, 9000, "L", 205],
      ["DEMO-GAS", "Gas refrigerante R134a (garrafa)", "Dupont", 5, 3, 24000, 32000, "KG", 13],
    ];
    for (const [codigo, nombre, marca, actual, minimo, costo, venta, unidad, cap] of stock) {
      const [r] = await conn.query(
        `INSERT INTO repuestos_stock (taller_id, tipo, codigo, nombre, marca, stock_actual, stock_minimo, precio_costo, precio_venta, foto_url)
         VALUES (?, 'REPUESTO', ?, ?, ?, ?, ?, ?, ?, NULL)`,
        [tallerId, codigo, nombre, marca, actual, minimo, costo, venta],
      );
      await anotar("repuestos_stock", r.insertId);
      if (unidad) {
        try { await conn.query("UPDATE repuestos_stock SET unidad = ?, capacidad_envase = ? WHERE id = ? AND taller_id = ?", [unidad, cap, r.insertId, tallerId]); }
        catch (e) { if (e?.code !== "ER_BAD_FIELD_ERROR") throw e; }
      }
    }

    // Listas de precios de los dos proveedores (para probar el comparador)
    try {
      const filas = [[0, "Aceite 5W30 sintético 1L", "MOTUL", "DEMO-A5W30", 9800, 0], [1, "Aceite 5W30 sintético 1L", "MOTUL", "DEMO-A5W30", 11900, 1]];
      for (const [p, desc, marca, codigo, precio, iva] of filas) {
        const [r] = await conn.query(
          `INSERT INTO lista_precios_proveedor (taller_id, proveedor_id, proveedor, marca, codigo, descripcion, precio, iva_incluido, fecha_lista)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURDATE())`,
          [tallerId, provs[p].id, provs[p].nombre, marca, codigo, desc, precio, iva],
        );
        await anotar("lista_precios_proveedor", r.insertId);
      }
    } catch (e) {
      if (e?.code !== "ER_NO_SUCH_TABLE" && e?.code !== "ER_BAD_FIELD_ERROR") throw e;
    }

    // Órdenes en distintos estados
    for (const o of ORDENES) {
      const v = vehiculos[o.v];
      const total = o.mo + o.rep;
      const [r] = await conn.query(
        `INSERT INTO ordenes_trabajo (taller_id, vehiculo_id, falla_declarada, diagnostico_tecnico, kilometraje_ingreso, total_mano_obra, total_repuestos, total_final, estado)
         VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 'INGRESADO')`,
        [tallerId, v.id, o.falla, v.km, o.mo, o.rep, total],
      );
      await anotar("ordenes_trabajo", r.insertId);
      if (o.estado !== "INGRESADO") {
        await conn.query(
          "UPDATE ordenes_trabajo SET estado = ?, fecha_entrega = CASE WHEN ? = 'ENTREGADO' THEN NOW() ELSE fecha_entrega END WHERE id = ? AND taller_id = ?",
          [o.estado, o.estado, r.insertId, tallerId],
        );
      }
    }

    await conn.commit();
    const [[res]] = await conn.query("SELECT COUNT(*) AS n FROM demo_registros WHERE taller_id = ?", [tallerId]);
    return { registros: Number(res.n) };
  } catch (e) {
    try { await conn.rollback(); } catch { /* sin transacción abierta */ }
    if (e?.code === "ER_DUP_ENTRY") throw errorHttp("Ya existen datos con las mismas patentes o códigos demo en este taller. Borrá el demo anterior o los datos que chocan.", 409);
    if (e?.code === "ER_NO_SUCH_TABLE" || e?.code === "ER_BAD_FIELD_ERROR") throw errorHttp("A la base le falta alguna tabla o columna para cargar el demo: " + e.message, 503);
    throw e;
  } finally {
    conn.release();
  }
}

// Orden en que se borran (primero lo que depende de otras cosas).
const ORDEN_BORRADO = ["ordenes_trabajo", "lista_precios_proveedor", "repuestos_stock", "vehiculos", "clientes", "proveedores"];
const HIJOS_ORDEN = ["ot_repuestos", "ot_fotos", "ot_historial"];

async function borrar(tallerId) {
  const conn = await pool.getConnection();
  try {
    await asegurarTabla(conn);
    const [regs] = await conn.query("SELECT tabla, registro_id FROM demo_registros WHERE taller_id = ?", [tallerId]);
    if (!regs.length) return { borrados: 0 };
    await conn.beginTransaction();
    let borrados = 0;
    for (const tabla of ORDEN_BORRADO) {
      const ids = regs.filter((r) => r.tabla === tabla).map((r) => r.registro_id);
      if (!ids.length) continue;
      if (tabla === "ordenes_trabajo") {
        for (const hijo of HIJOS_ORDEN) {
          try { await conn.query(`DELETE FROM ${hijo} WHERE orden_id IN (?)`, [ids]); }
          catch (e) { if (e?.code !== "ER_NO_SUCH_TABLE" && e?.code !== "ER_BAD_FIELD_ERROR") throw e; }
        }
      }
      try {
        const [r] = await conn.query(`DELETE FROM ${tabla} WHERE taller_id = ? AND id IN (?)`, [tallerId, ids]);
        borrados += Number(r.affectedRows || 0);
      } catch (e) {
        if (e?.code !== "ER_NO_SUCH_TABLE") throw e;
      }
    }
    await conn.query("DELETE FROM demo_registros WHERE taller_id = ?", [tallerId]);
    await conn.commit();
    return { borrados };
  } catch (e) {
    try { await conn.rollback(); } catch { /* sin transacción abierta */ }
    if (e?.code === "ER_ROW_IS_REFERENCED_2") throw errorHttp("Algún dato demo ya se usó en otro lado (por ejemplo una factura o un cobro) y no se puede borrar solo. No se borró nada.", 409);
    throw e;
  } finally {
    conn.release();
  }
}

// IDs de los talleres que tienen datos demo cargados (para mostrar el botón correcto).
async function talleresConDemo() {
  try {
    await asegurarTabla(pool);
    const [rows] = await pool.query("SELECT DISTINCT taller_id FROM demo_registros");
    return new Set(rows.map((r) => Number(r.taller_id)));
  } catch {
    return new Set();
  }
}

module.exports = { cargar, borrar, talleresConDemo };
