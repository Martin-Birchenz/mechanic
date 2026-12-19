// Líquidos a granel: unidad en litros, envase y cantidades con decimales.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let sinColumnas = false;
let log = [];
const conn = {
  async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
  async query(sql, params = []) {
    log.push([sql, params]);
    if (/^\s*INSERT INTO compras_proveedor/.test(sql)) return [{ insertId: 1 }];
    return [{ affectedRows: 1 }];
  },
};
const pool = {
  async query(sql, params = []) {
    log.push([sql, params]);
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/^\s*SELECT .* FROM repuestos_stock WHERE taller_id = \?/s.test(sql)) return [[]];
    if (/^\s*SELECT \* FROM repuestos_stock WHERE id/s.test(sql)) return [[{ id: 5, codigo: "ACE", nombre: "Aceite" }]];
    if (/^\s*INSERT INTO repuestos_stock/.test(sql)) return [{ insertId: 50 }];
    if (/SET unidad|SET capacidad_envase|unidad = \?/.test(sql) && sinColumnas) throw Object.assign(new Error("Unknown column"), { code: "ER_BAD_FIELD_ERROR" });
    return [{ affectedRows: 1 }];
  },
  async execute() { return [[]]; },
  async getConnection() { return conn; },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: pool };
const app = require(path.join(BACKEND, "src/app"));
const tok = () => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "D" }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("líquidos a granel", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/gestion`;
  let n = 0;
  const call = async (method, url, body) => {
    const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok()}`, "X-Forwarded-For": `172.28.0.${++n}` }, body: JSON.stringify(body) });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 30));
    return { status: r.status, body: j };
  };
  const upd = () => log.find(([s]) => /^\s*UPDATE repuestos_stock SET (unidad|capacidad_envase)/.test(s));
  try {
    // Alta de un tambor de aceite
    let r = await call("POST", "/stock", { nombre: "Aceite 5W30", codigo: "ACE5W30", stock_actual: 205, stock_minimo: 20, precio_venta: 6500, unidad: "litros", capacidad_envase: "205" });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual(upd()[1], ["L", 205, 50, 4]);
    const ins = log.find(([s]) => /^\s*INSERT INTO repuestos_stock/.test(s));
    assert.ok(ins[1].includes(205) && ins[1].includes(20), "el stock queda en litros, sin redondear");

    // Garrafa de gas: se mide en kilos
    log = [];
    r = await call("POST", "/stock", { nombre: "Gas R134a 13kg", codigo: "GAS13", stock_actual: 13, stock_minimo: 1.5, precio_venta: 30000, unidad: "kilos", capacidad_envase: "13" });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual(upd()[1], ["KG", 13, 50, 4]);

    // Un repuesto común no pasa por la columna de unidad
    log = [];
    r = await call("POST", "/stock", { nombre: "Filtro", codigo: "FIL1" });
    assert.equal(r.status, 201); assert.equal(upd(), undefined);

    // Edición de la capacidad y de la unidad
    log = [];
    r = await call("PATCH", "/stock/5", { unidad: "u", capacidad_envase: "" });
    assert.equal(r.status, 200);
    assert.deepEqual(upd()[1], ["u", null, "5", 4]);

    // Stock con decimales
    log = [];
    r = await call("PATCH", "/stock/5", { stock_actual: 187.5 });
    assert.equal(r.status, 200);
    assert.ok(log.some(([s, p]) => /SET stock_actual/.test(s) && p.includes(187.5)));

    // Compra de litros con decimales: no se redondea; inválida/0 queda en 1
    log = [];
    r = await call("POST", "/compras", { descripcion: "Aceite", cantidad: 204.5, costo_unitario: 3000, stock_item_id: 5, condicion: "CONTADO" });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const compra = log.find(([s]) => /^\s*INSERT INTO compras_proveedor/.test(s));
    assert.ok(compra[1].includes(204.5) && compra[1].includes(204.5 * 3000));
    const suma = log.find(([s]) => /stock_actual = stock_actual \+/.test(s));
    assert.equal(suma[1][0], 204.5, "suma los litros al stock");

    // Base sin migrar: lo común sigue andando y los líquidos avisan qué falta
    sinColumnas = true;
    r = await call("POST", "/stock", { nombre: "Filtro 2", codigo: "FIL2" });
    assert.equal(r.status, 201);
    r = await call("POST", "/stock", { nombre: "Aceite B", codigo: "ACEB", unidad: "L" });
    assert.equal(r.status, 409);
    assert.match(r.body.message || r.body.error || JSON.stringify(r.body), /agregar-liquidos-granel/);
  } finally { server.close(); }
});
