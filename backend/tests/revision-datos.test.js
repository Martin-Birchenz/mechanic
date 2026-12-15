const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let sinListas = false, params = [];
const fakePool = {
  async query(sql, p = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/FROM repuestos_stock/.test(sql)) { params.push(p); return [[{ mano_de_obra: "28", articulos: "657", sin_precio: "1", sin_costo: "657", en_cero: "170", vendiendo_bajo_costo: "0" }]]; }
    if (/FROM lista_precios_proveedor/.test(sql)) {
      if (sinListas) throw Object.assign(new Error("x"), { code: "ER_NO_SUCH_TABLE" });
      params.push(p); return [[{ total: "408", sin_proveedor: "408", iva_sin_definir: "408" }]];
    }
    return [[]];
  },
  async execute() { return [[]]; },
  async getConnection() { return { release() {}, query: async () => [[]] }; },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o = {}) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "D", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });
async function get(token = tok()) {
  const server = app.listen(0);
  try {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/gestion/revision-datos`, { headers: { Authorization: `Bearer ${token}` } });
    return { status: r.status, body: await r.json() };
  } finally { server.close(); }
}

test("revisión de datos: avisa lo pendiente, filtra por taller y es solo para admins", async () => {
  params = []; sinListas = false;
  let r = await get();
  assert.equal(r.status, 200);
  const claves = r.body.data.avisos.map((a) => a.clave);
  assert.deepEqual(claves, ["sin_precio", "sin_costo", "listas_sin_proveedor", "listas_iva"], "no muestra los avisos en 0");
  assert.equal(r.body.data.totales.articulos, 657);
  assert.ok(params.every((p) => p.includes(4)), "todas las consultas filtran por el taller");
  assert.equal((await get(tok({ rol: "MECANICO" }))).status, 403);
});

test("revisión de datos: si no existen las tablas de listas, igual responde", async () => {
  sinListas = true;
  const r = await get();
  assert.equal(r.status, 200);
  assert.ok(!r.body.data.avisos.some((a) => a.clave.startsWith("listas")));
});
