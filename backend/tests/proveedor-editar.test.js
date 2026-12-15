// Editar un proveedor: si cambia el nombre, se actualiza en su lista, compras y pagos.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

const PROVS = [{ id: 1, taller_id: 4, nombre: "Distribuidora Maciá" }, { id: 2, taller_id: 4, nombre: "Autonáutica" }, { id: 3, taller_id: 9, nombre: "Ajena" }];
const log = [];
const conn = {
  async beginTransaction() { log.push("BEGIN"); },
  async commit() { log.push("COMMIT"); },
  async rollback() { log.push("ROLLBACK"); },
  release() {},
  async query(sql, params = []) {
    if (/SELECT id, nombre FROM proveedores WHERE id = \? AND taller_id = \? FOR UPDATE/.test(sql)) return [PROVS.filter((p) => p.id === Number(params[0]) && p.taller_id === params[1])];
    if (/SELECT id, nombre FROM proveedores WHERE taller_id = \? AND id <> \?/.test(sql)) return [PROVS.filter((p) => p.taller_id === params[0] && p.id !== params[1])];
    if (/^UPDATE proveedores SET/.test(sql)) { log.push(["PROV", sql, params]); return [{}]; }
    if (/^UPDATE (lista_precios_proveedor|compras_proveedor|cuenta_corriente_mov)/.test(sql)) {
      if (!/taller_id = \?/.test(sql)) throw new Error("sin filtro de taller: " + sql);
      log.push(["REN", sql.split(" ")[1], params]);
      return [{}];
    }
    return [[]];
  },
};
const fakePool = { async query(sql) { if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }]; return [[]]; }, async execute() { return [[]]; }, async getConnection() { return conn; } };
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "Diego", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("editar proveedor", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (id, body, token = tok()) => {
    const r = await fetch(`${base}/api/gestion/proveedores/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.28.0.${++n}` }, body: JSON.stringify(body) });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 40));
    return { status: r.status, body: j };
  };
  try {
    let r = await call(1, { telefono: "3434 111", rubro: "Frenos" });
    assert.equal(r.status, 200);
    assert.deepEqual(log.filter((x) => Array.isArray(x) && x[0] === "REN"), [], "sin cambiar el nombre no toca lo demás");

    log.length = 0;
    r = await call(1, { nombre: "Maciá Repuestos" });
    assert.equal(r.status, 200);
    const ren = log.filter((x) => Array.isArray(x) && x[0] === "REN").map((x) => x[1]).sort();
    assert.deepEqual(ren, ["compras_proveedor", "cuenta_corriente_mov", "lista_precios_proveedor"]);
    assert.ok(log.includes("COMMIT"));

    log.length = 0;
    assert.equal((await call(1, { nombre: "autonáutica" })).status, 409, "nombre repetido");
    assert.ok(log.includes("ROLLBACK"));
    assert.equal((await call(1, {})).status, 400);
    assert.equal((await call(1, { nombre: "x" })).status, 400);
    assert.equal((await call(3, { rubro: "x" })).status, 404, "proveedor de otro taller");
    assert.equal((await call(1, { rubro: "x" }, tok({ rol: "MECANICO" }))).status, 403);
  } finally { server.close(); }
});
