// Presupuestos: los códigos y el vínculo con el stock viajan hasta la orden, y al aprobar se descuenta stock.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let columnasDeCodigo = true; // false = base sin el ALTER de códigos
const log = [];
const consultasExecute = [];
const presupuestoItems = [
  { id: 1, presupuesto_id: 5, stock_item_id: 11, codigo: "FIL-ACE", descripcion: "Filtro de aceite (Mann)", cantidad: 2, precio_unitario: 13500, subtotal: 27000 },
  { id: 2, presupuesto_id: 5, stock_item_id: 10, codigo: "MO-001", descripcion: "Cambio de aceite", cantidad: 1, precio_unitario: 20000, subtotal: 20000 },
  { id: 3, presupuesto_id: 5, stock_item_id: null, codigo: null, descripcion: "Repuesto manual", cantidad: 1, precio_unitario: 5000, subtotal: 5000 },
];
const sinColumna = () => { const e = new Error("Unknown column"); e.code = "ER_BAD_FIELD_ERROR"; return e; };

const conn = {
  async beginTransaction() { log.push("BEGIN"); },
  async commit() { log.push("COMMIT"); },
  async rollback() { log.push("ROLLBACK"); },
  release() {},
  async query(sql, params = []) {
    if (/INSERT INTO presupuestos\s/.test(sql)) return [{ insertId: 5 }];
    if (/INSERT INTO presupuesto_items/.test(sql)) {
      if (/stock_item_id/.test(sql)) { if (!columnasDeCodigo) throw sinColumna(); log.push(["ITEM", params]); }
      else log.push(["ITEM_SIN_CODIGO", params]);
      return [{}];
    }
    if (/FROM presupuestos p\s+INNER JOIN vehiculos/.test(sql)) return [[{ id: 5, vehiculo_id: 1, falla_declarada: "Service", kilometraje: 80000, total_mano_obra: 0, total_repuestos: 52000, total_final: 52000, estado: params[0] === "6" ? "APROBADO" : "PENDIENTE", orden_generada_id: params[0] === "6" ? 99 : null }].filter((p) => params[0] !== "404")];
    if (/SELECT \* FROM presupuesto_items/.test(sql)) return [presupuestoItems];
    if (/INSERT INTO ordenes_trabajo/.test(sql)) return [{ insertId: 77 }];
    if (/SELECT precio_costo FROM repuestos_stock/.test(sql)) return [[{ precio_costo: params[0] === 11 ? 8500 : 0 }]];
    if (/INSERT INTO ot_repuestos/.test(sql)) {
      if (/stock_item_id/.test(sql)) { if (!columnasDeCodigo) throw sinColumna(); log.push(["OT_REP", params]); }
      else log.push(["OT_REP_SIN_CODIGO", params]);
      return [{}];
    }
    if (/UPDATE repuestos_stock/.test(sql)) { log.push(["STOCK", params, /<> 'MANO_DE_OBRA'/.test(sql)]); return [{}]; }
    if (/UPDATE presupuestos/.test(sql)) { log.push(["APROBAR", params]); return [{}]; }
    return [[]];
  },
};
const fakePool = {
  async query(sql, params = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/FROM presupuestos p\s+INNER JOIN vehiculos v/.test(sql) && /ORDER BY p.created_at/.test(sql)) {
      if (/pi\.codigo/.test(sql) && !columnasDeCodigo) throw sinColumna();
      return [[{ id: 5, patente: "AG482FM", items: JSON.stringify([{ id: 1, descripcion: "x" }]), token_publico: "secreto" }]];
    }
    return [[]];
  },
  async execute(sql) { consultasExecute.push(sql); return [[]]; },
  async getConnection() { return conn; },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "Diego", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("presupuestos con códigos y stock", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (method, url, body) => {
    const r = await fetch(base + "/api/presupuestos" + url, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok()}`, "X-Forwarded-For": `172.35.0.${++n}` }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 60));
    return { status: r.status, body: j };
  };
  try {
    // 1) Alta: guarda vínculo y código de cada ítem
    log.length = 0;
    let r = await call("POST", "/", { vehiculo_id: 1, falla_declarada: "Service", items: [{ stock_item_id: 11, codigo: " FIL-ACE ", descripcion: "Filtro de aceite (Mann)", cantidad: 2, precio_unitario: 13500 }, { descripcion: "Manual", cantidad: 1, precio_unitario: 100 }] });
    assert.equal(r.status, 201);
    const items = log.filter((x) => Array.isArray(x) && x[0] === "ITEM").map((x) => x[1]);
    assert.deepEqual(items[0], [5, 11, "FIL-ACE", "Filtro de aceite (Mann)", 2, 13500, 27000]);
    assert.deepEqual(items[1].slice(1, 3), [null, null]);

    // 2) Alta en una base sin las columnas: sigue funcionando como antes
    columnasDeCodigo = false; log.length = 0;
    r = await call("POST", "/", { vehiculo_id: 1, falla_declarada: "Service", items: [{ stock_item_id: 11, codigo: "FIL-ACE", descripcion: "Filtro", cantidad: 1, precio_unitario: 10 }] });
    assert.equal(r.status, 201);
    assert.equal(log.filter((x) => Array.isArray(x) && x[0] === "ITEM_SIN_CODIGO").length, 1);
    columnasDeCodigo = true;

    // 3) Aprobar: la orden lleva códigos y costos del catálogo, y se descuenta stock solo de repuestos
    log.length = 0;
    r = await call("POST", "/5/convertir");
    assert.equal(r.status, 201);
    const rep = log.filter((x) => Array.isArray(x) && x[0] === "OT_REP").map((x) => x[1]);
    assert.deepEqual(rep[0], [77, 11, "FIL-ACE", "Filtro de aceite (Mann)", 2, 8500, 13500, 27000]);
    assert.deepEqual(rep[2], [77, null, null, "Repuesto manual", 1, 0, 5000, 5000]);
    const stock = log.filter((x) => Array.isArray(x) && x[0] === "STOCK");
    assert.equal(stock.length, 2, "solo ítems vinculados al catálogo descuentan");
    assert.deepEqual(stock[0].slice(1, 2)[0], [2, 11, 4]);
    assert.ok(stock.every((s) => s[2] === true), "la mano de obra nunca descuenta stock");
    assert.deepEqual(log.filter((x) => typeof x === "string"), ["BEGIN", "COMMIT"]);

    // 4) Ya convertido o inexistente: no toca stock
    log.length = 0;
    assert.equal((await call("POST", "/6/convertir")).status, 400);
    assert.equal((await call("POST", "/404/convertir")).status, 404);
    assert.ok(!log.some((x) => Array.isArray(x) && x[0] === "STOCK"));

    // 5) Aprobar en base sin las columnas de ot_repuestos: igual convierte, sin descontar por vínculo roto
    columnasDeCodigo = false; log.length = 0;
    r = await call("POST", "/5/convertir");
    assert.equal(r.status, 201);
    assert.equal(log.filter((x) => Array.isArray(x) && x[0] === "OT_REP_SIN_CODIGO").length, 3);
    columnasDeCodigo = true;

    // 6) Listado: trae códigos, no expone el token, y funciona sin las columnas
    r = await call("GET", "/");
    assert.equal(r.status, 200);
    assert.equal(r.body.data[0].token_publico, undefined);
    columnasDeCodigo = false;
    assert.equal((await call("GET", "/")).status, 200);
  } finally { server.close(); }
});

test("detalle de orden: si el repuesto no guardó código, se usa el del catálogo", async () => {
  const otRepository = require(path.join(BACKEND, "src/repositories/ot.repository"));
  consultasExecute.length = 0;
  await otRepository.findById(4, 1);
  const sql = consultasExecute[0];
  assert.match(sql, /COALESCE\(r\.codigo, \(SELECT s\.codigo FROM repuestos_stock s WHERE s\.id = r\.stock_item_id AND s\.taller_id = ot\.taller_id\)\)/);
});
