// Compras a proveedor: la fecha de vencimiento es opcional y solo se guarda en cuenta corriente.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let sinColumna = false;
const inserts = [];
const conn = {
  async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
  async query(sql, params = []) {
    if (/^\s*INSERT INTO compras_proveedor/.test(sql)) {
      const conVenc = /fecha_vencimiento/.test(sql);
      if (conVenc && sinColumna) throw Object.assign(new Error("Unknown column"), { code: "ER_BAD_FIELD_ERROR" });
      inserts.push({ conVenc, params });
      return [{ insertId: 1 }];
    }
    return [{ affectedRows: 1 }];
  },
};
const fakePool = { async query(sql) { if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }]; return [[]]; }, async execute() { return [[]]; }, async getConnection() { return conn; } };
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = () => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "D" }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("compra con vencimiento", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (body) => {
    const r = await fetch(`${base}/api/gestion/compras`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok()}`, "X-Forwarded-For": `172.26.0.${++n}` }, body: JSON.stringify({ descripcion: "Aceite", cantidad: 2, costo_unitario: 1000, proveedor_id: 1, ...body }) });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 40));
    return { status: r.status, body: j };
  };
  try {
    let r = await call({ condicion: "CTA_CTE", fecha_vencimiento: "2026-12-30" });
    assert.equal(r.status, 201);
    assert.equal(inserts.at(-1).conVenc, true); assert.equal(inserts.at(-1).params.at(-1), "2026-12-30");

    await call({ condicion: "CONTADO", fecha_vencimiento: "2026-12-30" });
    assert.equal(inserts.at(-1).params.at(-1), null, "al contado no hay vencimiento");

    await call({ condicion: "CTA_CTE" });
    assert.equal(inserts.at(-1).params.at(-1), null, "sin fecha queda vacío");

    assert.equal((await call({ condicion: "CTA_CTE", fecha_vencimiento: "mañana" })).status, 400);
    assert.equal((await call({ condicion: "CTA_CTE", fecha_vencimiento: "2026-13-45" })).status, 400);

    sinColumna = true; // base sin migrar: la compra se guarda igual
    r = await call({ condicion: "CTA_CTE", fecha_vencimiento: "2026-12-30" });
    assert.equal(r.status, 201); assert.equal(inserts.at(-1).conVenc, false);
  } finally { server.close(); }
});
