// Editar una orden: ajusta el stock, recalcula totales, bloquea si está facturada o si queda por debajo de lo cobrado.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let STOCK, REPS, ORDEN, FACTURADA, PAGADO, log;
const reset = () => {
  STOCK = [{ id: 1, taller_id: 4, stock_actual: 10 }, { id: 2, taller_id: 4, stock_actual: 10 }];
  REPS = [{ stock_item_id: 1, codigo: null, cantidad: 2 }];
  ORDEN = { id: 5, total_mano_obra: 1000, total_repuestos: 400, vehiculo_id: 3, falla: "vieja", km: 100 };
  FACTURADA = false; PAGADO = 0; log = [];
};
reset();
const conn = {
  async beginTransaction() { this.snap = JSON.stringify({ STOCK, REPS, ORDEN }); },
  async commit() { log.push("commit"); },
  async rollback() { log.push("rollback"); ({ STOCK, REPS, ORDEN } = JSON.parse(this.snap)); },
  release() {},
  async query(sql, params = []) {
    if (/FROM ordenes_trabajo WHERE id = \? AND taller_id = \? AND deleted_at IS NULL FOR UPDATE/.test(sql)) {
      return [params[0] === ORDEN.id && params[1] === 4 ? [ORDEN] : []];
    }
    if (/FROM comprobantes_arca/.test(sql)) return [FACTURADA ? [{ id: 1 }] : []];
    if (/^SELECT.*FROM ot_repuestos WHERE orden_id/.test(sql)) return [REPS];
    if (/^DELETE FROM ot_repuestos/.test(sql)) { REPS = []; return [{}]; }
    if (/^INSERT INTO ot_repuestos/.test(sql)) { REPS.push({ stock_item_id: params[1], codigo: params[2], cantidad: params[4] }); return [{}]; }
    if (/^UPDATE repuestos_stock SET stock_actual = stock_actual \+ \?/.test(sql)) { STOCK.find((s) => s.id === params[1]).stock_actual += params[0]; return [{}]; }
    if (/^UPDATE repuestos_stock SET stock_actual = GREATEST/.test(sql)) { const s = STOCK.find((x) => x.id === params[1]); s.stock_actual = Math.max(0, s.stock_actual - params[0]); return [{}]; }
    if (/^SELECT nombre, stock_actual FROM repuestos_stock/.test(sql)) { const it = STOCK.find((x) => x.id === params[1]); return [it ? [{ nombre: "Filtro", stock_actual: it.stock_actual }] : []]; }
    if (/SUM\(monto\)/.test(sql)) return [[{ total: PAGADO }]];
    if (/^UPDATE ordenes_trabajo SET/.test(sql)) { ORDEN.sets = sql; ORDEN.vals = params; return [{}]; }
    return [{}];
  },
};
const fakePool = { async getConnection() { return Object.create(conn); }, async execute() { return [[]]; }, async query(sql) { if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }]; return [[]]; } };
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = () => jwt.sign({ userId: 7, tallerId: 4, rol: "MECANICO", nombre: "Mec" }, process.env.JWT_SECRET, { expiresIn: "1h" });

async function patch(id, body) {
  const server = app.listen(0);
  try {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/ordenes/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok()}` }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  } finally { server.close(); }
}

test("editar orden: devuelve el stock viejo, descuenta el nuevo y recalcula totales", async () => {
  reset();
  const r = await patch(5, { total_mano_obra: 2000, repuestos: [{ stock_item_id: 2, descripcion: "Filtro", cantidad: 3, precio_unitario: 100 }] });
  assert.equal(r.status, 200);
  assert.equal(STOCK[0].stock_actual, 12, "se devolvieron los 2 de la versión anterior");
  assert.equal(STOCK[1].stock_actual, 7, "se descontaron los 3 nuevos");
  assert.equal(r.body.data.totalFinal, 2300);
  assert.equal(REPS.length, 1);
});

test("editar orden: solo cambiar el texto no toca repuestos ni stock", async () => {
  reset();
  const r = await patch(5, { falla_declarada: "Ruido en el tren delantero" });
  assert.equal(r.status, 200);
  assert.equal(STOCK[0].stock_actual, 10);
  assert.equal(REPS.length, 1);
  assert.equal(r.body.data.totalFinal, 1400);
});

test("editar orden: facturada no se puede editar (409) y no cambia nada", async () => {
  reset(); FACTURADA = true;
  const r = await patch(5, { total_mano_obra: 1 });
  assert.equal(r.status, 409);
  assert.match(r.body.message, /nota de crédito/);
  assert.equal(STOCK[0].stock_actual, 10);
});

test("editar orden: el total no puede quedar por debajo de lo ya cobrado", async () => {
  reset(); PAGADO = 1300;
  const r = await patch(5, { total_mano_obra: 0, repuestos: [] });
  assert.equal(r.status, 400);
  assert.equal(STOCK[0].stock_actual, 10, "se deshizo todo");
  assert.equal(REPS.length, 1);
});

test("editar orden: otra orden o de otro taller da 404", async () => {
  reset();
  const r = await patch(99, { falla_declarada: "algo largo" });
  assert.equal(r.status, 404);
});

test("editar orden: si el stock no alcanza se guarda igual y avisa qué falta", async () => {
  reset();
  const r = await patch(5, { repuestos: [{ stock_item_id: 2, descripcion: "Filtro", cantidad: 15, precio_unitario: 100 }, { stock_item_id: 1, descripcion: "Otro", cantidad: 1, precio_unitario: 50 }] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.faltantes, [{ nombre: "Filtro", pedido: 15, disponible: 10 }]);
  assert.equal(STOCK[1].stock_actual, 0, "el stock no queda negativo");
});
