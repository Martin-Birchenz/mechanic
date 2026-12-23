// Sumar un vehículo a un cliente que ya existe: no lo duplica y no deja usar clientes de otro taller.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let consultas = [];
const responder = async (sql, params = []) => {
  consultas.push({ sql, params });
  if (/SELECT id FROM clientes WHERE id/.test(sql)) return [params[0] === 7 && params[1] === 4 ? [{ id: 7 }] : []];
  if (/SELECT id, nombre_completo, telefono, email/.test(sql)) return [params[0] === 4 ? [{ id: 7, nombre_completo: "Juan" }] : []];
  if (/INSERT INTO/.test(sql)) return [{ insertId: 50 }];
  return [[]];
};
const nada = async () => {};
const fakePool = {
  query: responder,
  execute: responder,
  async getConnection() { return { execute: responder, query: responder, beginTransaction: nada, commit: nada, rollback: nada, release() {} }; },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const token = jwt.sign({ userId: 7, tallerId: 4, rol: "MECANICO", nombre: "Diego" }, process.env.JWT_SECRET, { expiresIn: "1h" });

async function call(method, url, body) {
  consultas = [];
  const server = app.listen(0);
  try {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api${url}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  } finally { server.close(); }
}
const auto = { patente: "AB123CD", marca: "Fiat", modelo: "Cronos" };
const inserto = (tabla) => consultas.find((c) => c.sql.includes(`INSERT INTO ${tabla} `));

test("con cliente_id suma el vehículo sin crear otro cliente", async () => {
  const r = await call("POST", "/clientes-vehiculos", { ...auto, cliente_id: 7, nombre_completo: "Juan", telefono: "" });
  assert.equal(r.status, 201);
  assert.equal(inserto("clientes"), undefined);
  assert.deepEqual(inserto("vehiculos").params.slice(0, 2), [4, 7]);
});

test("un cliente de otro taller da 404 y no guarda nada", async () => {
  const r = await call("POST", "/clientes-vehiculos", { ...auto, cliente_id: 8 });
  assert.equal(r.status, 404);
  assert.equal(inserto("vehiculos"), undefined);
});

test("sin cliente_id crea el cliente y sigue validando con mensajes claros", async () => {
  let r = await call("POST", "/clientes-vehiculos", { ...auto, nombre_completo: "Ana Gómez", telefono: "3435123456" });
  assert.equal(r.status, 201);
  assert.ok(inserto("clientes"));
  assert.deepEqual(inserto("vehiculos").params.slice(0, 2), [4, 50]);
  r = await call("POST", "/clientes-vehiculos", { ...auto, patente: "XX", nombre_completo: "Ana Gómez", telefono: "3435123456" });
  assert.equal(r.status, 400);
  assert.match(r.body.message, /Formato de patente/);
  r = await call("POST", "/clientes-vehiculos", auto);
  assert.equal(r.status, 400);
});

test("la lista de clientes es solo la del taller", async () => {
  const r = await call("GET", "/gestion/clientes-lista");
  assert.equal(r.status, 200);
  assert.equal(r.body.data.length, 1);
  assert.deepEqual(consultas.find((c) => /FROM clientes/.test(c.sql)).params, [4]);
});
