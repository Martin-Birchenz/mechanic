// Aumento masivo de precios por porcentaje: validaciones y filtro por taller y tipo.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

const updates = [];
const fakePool = {
  async query(sql, params = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/UPDATE repuestos_stock/.test(sql)) { updates.push({ sql, params }); return [{ affectedRows: 3 }]; }
    return [[]];
  },
  async execute() { return [[]]; },
  async getConnection() { return { release() {}, query: async () => [[]] }; },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "Diego", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("ajuste de precios por porcentaje", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (body, token = tok()) => {
    const r = await fetch(`${base}/api/gestion/stock/ajuste-porcentaje`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.32.0.${++n}` }, body: JSON.stringify(body) });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 60));
    return { status: r.status, body: j };
  };
  try {
    let r = await call({ tipo: "MANO_DE_OBRA", porcentaje: 5 });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.actualizados, 3);
    assert.deepEqual(updates[0].params, [5, 4, "MANO_DE_OBRA"]);
    assert.match(updates[0].sql, /taller_id = \? AND tipo = \?/);

    updates.length = 0;
    for (const body of [
      { tipo: "MANO_DE_OBRA", porcentaje: 0 },
      { tipo: "MANO_DE_OBRA", porcentaje: 500 },
      { tipo: "MANO_DE_OBRA", porcentaje: -80 },
      { tipo: "MANO_DE_OBRA", porcentaje: "abc" },
      { tipo: "OTRO", porcentaje: 5 },
      { porcentaje: 5 },
    ]) assert.equal((await call(body)).status, 400, JSON.stringify(body));
    assert.equal((await call({ tipo: "MANO_DE_OBRA", porcentaje: 5 }, tok({ rol: "MECANICO" }))).status, 403);
    assert.equal(updates.length, 0);
    r = await call({ tipo: "MANO_DE_OBRA", porcentaje: -10 });
    assert.equal(r.status, 200);
  } finally { server.close(); }
});
