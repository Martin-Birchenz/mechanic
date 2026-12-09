// Pago a proveedor: baja la deuda y registra el egreso en una sola transacción.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let saldoProv = 85000;
const log = [];
const conn = {
  async beginTransaction() { log.push("BEGIN"); },
  async commit() { log.push("COMMIT"); },
  async rollback() { log.push("ROLLBACK"); },
  release() {},
  async query(sql, params = []) {
    if (/SELECT id, nombre, saldo FROM proveedores/.test(sql)) {
      if (Number(params[0]) === 404 || params[1] !== 4) return [[]];
      return [[{ id: 1, nombre: "Distribuidora Maciá", saldo: saldoProv }]];
    }
    if (/UPDATE proveedores SET saldo = saldo - \?/.test(sql)) { saldoProv -= params[0]; log.push(["UPDATE", params[0]]); return [{}]; }
    if (/INSERT INTO egresos_caja/.test(sql)) { log.push(["EGRESO", params]); return [{ insertId: 1 }]; }
    return [[]];
  },
};
const fakePool = {
  async query(sql) { if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }]; return [[]]; },
  async execute() { return [[]]; },
  async getConnection() { return conn; },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "Diego", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("pago a proveedor", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (url, body, token = tok()) => {
    const r = await fetch(base + url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.31.0.${++n}` }, body: JSON.stringify(body) });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 60));
    return { status: r.status, body: j };
  };
  try {
    let r = await call("/api/gestion/proveedores/1/pagos", { monto: 10000, metodo_pago: "EFECTIVO", notas: "Pago a cuenta" });
    assert.equal(r.status, 201);
    assert.equal(r.body.data.saldo, 75000);
    assert.deepEqual(log.filter((x) => typeof x === "string"), ["BEGIN", "COMMIT"]);
    const eg = log.find((x) => Array.isArray(x) && x[0] === "EGRESO")[1];
    assert.equal(eg[0], 4); assert.equal(eg[2], 10000); assert.equal(eg[3], "EFECTIVO");
    assert.match(eg[1], /Pago Proveedor \(Distribuidora Maciá\)/);

    log.length = 0;
    r = await call("/api/gestion/proveedores/1/pagos", { monto: 999999, metodo_pago: "EFECTIVO" });
    assert.equal(r.status, 400); assert.match(r.body.message || "", /supera la deuda/);
    assert.ok(log.includes("ROLLBACK")); assert.ok(!log.some((x) => Array.isArray(x)));

    assert.equal((await call("/api/gestion/proveedores/1/pagos", { monto: 0 })).status, 400);
    assert.equal((await call("/api/gestion/proveedores/1/pagos", { monto: 5, metodo_pago: "CRIPTO" })).status, 400);
    assert.equal((await call("/api/gestion/proveedores/404/pagos", { monto: 5 })).status, 404);
    assert.equal((await call("/api/gestion/proveedores/1/pagos", { monto: 5 }, tok({ rol: "MECANICO" }))).status, 403);
    assert.equal(saldoProv, 75000);
  } finally { server.close(); }
});
