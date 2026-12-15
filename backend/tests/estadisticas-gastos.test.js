// Gastos fijos y estadísticas: validaciones, aislamiento por taller, cálculo de ganancia y porcentajes de pago.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let GASTOS = [];
let sinMostrador = false;
const consultas = [];
const fakePool = {
  async query(sql, params = []) {
    consultas.push({ sql, params });
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/^CREATE TABLE IF NOT EXISTS gastos_fijos/.test(sql)) return [{}];
    if (/^SELECT id, concepto, categoria, monto_mensual/.test(sql)) return [GASTOS.filter((g) => g.taller_id === params[0])];
    if (/^INSERT INTO gastos_fijos/.test(sql)) { GASTOS.push({ id: GASTOS.length + 1, taller_id: params[0], concepto: params[1], categoria: params[2], monto_mensual: params[3], activo: 1 }); return [{ insertId: GASTOS.length }]; }
    if (/^UPDATE gastos_fijos/.test(sql)) { const g = GASTOS.find((x) => x.id === params[params.length - 2] && x.taller_id === params[params.length - 1]); return [{ affectedRows: g ? 1 : 0 }]; }
    if (/^DELETE FROM gastos_fijos/.test(sql)) { GASTOS = GASTOS.filter((g) => !(g.id === params[0] && g.taller_id === params[1])); return [{}]; }
    if (/FROM gastos_fijos WHERE taller_id = \? AND activo = 1/.test(sql)) return [[{ total: "300000" }]];
    if (/FROM ventas_mostrador/.test(sql)) {
      if (sinMostrador) throw Object.assign(new Error("no table"), { code: "ER_NO_SUCH_TABLE" });
      if (/GROUP BY metodo_pago/.test(sql)) return [[{ metodo: "EFECTIVO", total: "10000", cant: 2 }]];
      if (/precio_costo/.test(sql)) return [[{ costo: "4000" }]];
      return [[{ vendido: "10000", cant: 2 }]];
    }
    if (/GROUP BY DATE_FORMAT\(fecha_ingreso, '%Y-%m-%d'\)/.test(sql)) return [[{ dia: "2026-12-01", trabajos: 2, vendido: "60000" }, { dia: "2026-12-03", trabajos: 1, vendido: "40000" }]];
    if (/COALESCE\(SUM\(total_mano_obra\)/.test(sql)) return [[{ trabajos: 3, vendido: "100000", mano_obra: "60000", repuestos: "40000" }]];
    if (/ot_repuestos r JOIN/.test(sql)) return [[{ costo: "25000" }]];
    if (/FROM pagos p JOIN ordenes_trabajo/.test(sql)) return [[{ metodo: "TRANSFERENCIA", total: "60000", cant: 2 }, { metodo: "EFECTIVO", total: "30000", cant: 1 }]];
    if (/FROM egresos_caja/.test(sql)) return [[{ total: "20000" }]];
    if (/TIMESTAMPDIFF/.test(sql)) return [[{ cant: 2, minutos: "270" }]];
    if (/GROUP BY DATE_FORMAT\(fecha_ingreso, '%Y-%m'\)/.test(sql)) return [[{ mes: "2026-11", trabajos: 5, vendido: "200000" }, { mes: "2026-12", trabajos: 3, vendido: "100000" }]];
    if (/JOIN clientes c/.test(sql)) return [[{ id: 1, nombre: "Juan", telefono: "343", ordenes: 3, gastado: "90000", ultima_visita: "2026-12-03" }]];
    return [[]];
  },
  async execute() { return [[]]; },
  async getConnection() { return { release() {}, query: async () => [[]] }; },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o = {}) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "Diego", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

async function call(method, url, body, token = tok()) {
  const server = app.listen(0);
  try {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/gestion${url}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json() };
  } finally { server.close(); }
}

test("gastos fijos: crear, listar con total, validar y aislar por taller", async () => {
  GASTOS = [{ id: 50, taller_id: 9, concepto: "De otro taller", categoria: "OTROS", monto_mensual: 1, activo: 1 }];
  let r = await call("POST", "/gastos-fijos", { concepto: "Sueldo Jeremías", categoria: "sueldos", monto_mensual: 250000 });
  assert.equal(r.status, 201);
  r = await call("POST", "/gastos-fijos", { concepto: "Luz", categoria: "LUZ", monto_mensual: 0 });
  assert.equal(r.status, 400);
  r = await call("POST", "/gastos-fijos", { concepto: "Algo", categoria: "INVENTADA", monto_mensual: 5 });
  assert.equal(r.status, 400);
  r = await call("GET", "/gastos-fijos");
  assert.equal(r.body.data.gastos.length, 1, "no ve los de otro taller");
  assert.equal(r.body.data.total_mensual, 250000);
  r = await call("PATCH", "/gastos-fijos/50", { activo: false });
  assert.equal(r.status, 404, "no se puede tocar uno de otro taller");
  r = await call("PATCH", "/gastos-fijos/2", { activo: false });
  assert.equal(r.status, 200);
});

test("gastos fijos y estadísticas: solo administradores", async () => {
  const mec = tok({ rol: "MECANICO" });
  assert.equal((await call("GET", "/gastos-fijos", null, mec)).status, 403);
  assert.equal((await call("GET", "/estadisticas", null, mec)).status, 403);
});

test("estadísticas: ganancia, porcentajes de pago y tiempos", async () => {
  sinMostrador = false;
  const r = await call("GET", "/estadisticas?mes=2026-12");
  assert.equal(r.status, 200);
  const d = r.body.data;
  assert.equal(d.trabajos, 3);
  assert.equal(d.vendido, 110000, "100000 de órdenes + 10000 de mostrador");
  assert.equal(d.costo_mercaderia, 29000);
  assert.equal(d.ganancia_bruta, 81000);
  assert.equal(d.ganancia_neta, 81000 - 20000 - 300000);
  assert.equal(d.costo_fijo_por_trabajo, 100000);
  assert.equal(d.tiempo_promedio_horas, 4.5);
  const transf = d.formas_pago.find((f) => f.metodo === "TRANSFERENCIA");
  const efec = d.formas_pago.find((f) => f.metodo === "EFECTIVO");
  assert.equal(transf.porcentaje, 60);
  assert.equal(efec.porcentaje, 40, "30000 de pagos + 10000 de mostrador sobre 100000");
  assert.equal(d.por_dia.length, 2);
  assert.equal(d.mejores_clientes[0].nombre, "Juan");
  for (const c of consultas.filter((x) => /ordenes_trabajo|pagos|egresos_caja|ventas_mostrador|gastos_fijos/.test(x.sql) && !/CREATE/.test(x.sql))) {
    assert.ok(c.params.includes(4), `filtra por taller: ${c.sql.slice(0, 50)}`);
  }
});

test("estadísticas: si no existe la tabla de mostrador, igual funciona", async () => {
  sinMostrador = true;
  const r = await call("GET", "/estadisticas?mes=2026-12");
  assert.equal(r.status, 200);
  assert.equal(r.body.data.vendido, 100000);
  const rr = await call("GET", "/estadisticas?mes=basura");
  assert.equal(rr.status, 200, "un mes inválido usa el mes actual");
});
