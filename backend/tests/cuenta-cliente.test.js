// Cuenta del cliente: totales, deuda por orden, aislamiento por taller y permisos.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

const consultas = [];
let tablaServicios = true;
const fakePool = {
  async query(sql, params = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    consultas.push({ sql, params });
    if (/FROM clientes\s+WHERE id/.test(sql)) {
      // cliente 7 es del taller 4; cualquier otra combinación no existe
      return [params[0] === 7 && params[1] === 4 ? [{ id: 7, nombre_completo: "Juan Dominguez", telefono: "3435611122", email: null, created_at: "2026-01-01" }] : []];
    }
    if (/FROM ordenes_trabajo ot/.test(sql)) {
      return [[
        { id: 30, estado: "EN_REPARACION", falla_declarada: "Tren delantero", total_final: "185000.00", fecha_ingreso: "2026-12-08", fecha_entrega: null, patente: "AG482FM", marca: "Toyota", modelo: "Hilux", pagado: "50000.00" },
        { id: 21, estado: "ENTREGADO", falla_declarada: "Service", total_final: "99350.00", fecha_ingreso: "2026-11-02", fecha_entrega: "2026-11-03", patente: "AG482FM", marca: "Toyota", modelo: "Hilux", pagado: "99350.00" },
        { id: 12, estado: "ENTREGADO", falla_declarada: "Frenos", total_final: "74000.10", fecha_ingreso: "2026-09-02", fecha_entrega: "2026-09-03", patente: "AB123CD", marca: "VW", modelo: "Gol", pagado: "70000.00" },
        { id: 9, estado: "ENTREGADO", falla_declarada: "Lavado", total_final: "10000.00", fecha_ingreso: "2026-08-01", fecha_entrega: "2026-08-01", patente: "AB123CD", marca: "VW", modelo: "Gol", pagado: "12000.00" },
      ]];
    }
    if (/FROM pagos p\s+INNER JOIN/.test(sql)) {
      return [[{ id: 5, orden_id: 30, monto: "50000.00", metodo_pago: "EFECTIVO", notas: "Seña", created_at: "2026-12-08T13:00:00.000Z", patente: "AG482FM" }]];
    }
    if (/FROM recordatorios_service/.test(sql)) {
      if (!tablaServicios) { const e = new Error("x"); e.code = "ER_NO_SUCH_TABLE"; throw e; }
      return [[{ id: 1, fecha_recordatorio: "2027-01-10", km_proximo: 95000, motivo: "Service", patente: "AG482FM" }]];
    }
    return [[]];
  },
  async execute() { return [[]]; },
  async getConnection() { return { release() {}, query: async () => [[]] }; },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "Diego", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("cuenta del cliente", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const get = async (url, token = tok()) => {
    const r = await fetch(base + "/api/clientes-vehiculos" + url, { headers: { Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.34.0.${++n}` } });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 60));
    return { status: r.status, body: j };
  };
  try {
    let r = await get("/cliente/7/cuenta");
    assert.equal(r.status, 200);
    const d = r.body.data;
    assert.equal(d.cliente.nombre_completo, "Juan Dominguez");
    assert.deepEqual(d.totales, { ordenes: 4, facturado: 368350.1, pagado: 231350, deuda: 139000.1, ordenes_con_saldo: 2, ultima_visita: "2026-12-08" });
    assert.deepEqual(d.ordenes.map((o) => o.saldo), [135000, 0, 4000.1, -2000]);
    assert.equal(d.ordenes[0].total_final, 185000); // un cobro de más en una orden no resta deuda de las otras
    assert.equal(d.pagos[0].monto, 50000);
    assert.equal(d.proximos_services.length, 1);

    // todas las consultas van filtradas por taller y por cliente
    for (const c of consultas.filter((x) => /ordenes_trabajo|FROM pagos|recordatorios/.test(x.sql))) {
      assert.deepEqual(c.params.slice(0, 2), [4, 7], c.sql.slice(0, 60));
    }

    // otro taller no ve clientes ajenos
    assert.equal((await get("/cliente/7/cuenta", tok({ tallerId: 9 }))).status, 404);
    assert.equal((await get("/cliente/999/cuenta")).status, 404);
    // el mecánico no ve la plata
    assert.equal((await get("/cliente/7/cuenta", tok({ rol: "MECANICO" }))).status, 403);

    // sin la tabla de recordatorios sigue funcionando
    tablaServicios = false;
    r = await get("/cliente/7/cuenta");
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data.proximos_services, []);
  } finally { server.close(); }
});
