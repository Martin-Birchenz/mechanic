// Demo de un taller: cargar datos de ejemplo y borrar exactamente esos.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let nextId = 100;
let registros = [];
const borradosDe = {}; // tabla -> ids
let log = [];
let referenciado = false;
const sql0 = (sql) => sql.replace(/\s+/g, " ").trim();
const handler = async (sql, params = []) => {
  sql = sql0(sql);
  log.push([sql, params]);
  if (/^CREATE TABLE/.test(sql)) return [{}];
  if (/SELECT id FROM talleres WHERE id/.test(sql)) return [params[0] === 5 ? [{ id: 5 }] : []];
  if (/^SELECT COUNT\(\*\) AS n FROM demo_registros/.test(sql)) return [[{ n: registros.filter((r) => r.taller_id === params[0]).length }]];
  if (/^INSERT INTO demo_registros/.test(sql)) { registros.push({ taller_id: params[0], tabla: params[1], registro_id: params[2] }); return [{}]; }
  if (/^INSERT INTO/.test(sql)) return [{ insertId: ++nextId }];
  if (/^SELECT tabla, registro_id FROM demo_registros/.test(sql)) return [registros.filter((r) => r.taller_id === params[0])];
  if (/^DELETE FROM demo_registros/.test(sql)) { registros = registros.filter((r) => r.taller_id !== params[0]); return [{}]; }
  if (/^DELETE FROM (ot_repuestos|ot_fotos|ot_historial)/.test(sql)) return [{ affectedRows: 0 }];
  if (/^DELETE FROM (\w+) WHERE taller_id = \? AND id IN/.test(sql)) {
    if (referenciado && /FROM clientes/.test(sql)) throw Object.assign(new Error("fk"), { code: "ER_ROW_IS_REFERENCED_2" });
    const tabla = sql.match(/^DELETE FROM (\w+)/)[1];
    assert.equal(params[0], 5, "solo borra del taller indicado");
    borradosDe[tabla] = params[1];
    return [{ affectedRows: params[1].length }];
  }
  if (/FROM talleres t/.test(sql)) return [[{ id: 5, nombre: "T", slug: "t" }]];
  if (/SELECT DISTINCT taller_id FROM demo_registros/.test(sql)) return [[...new Set(registros.map((r) => r.taller_id))].map((taller_id) => ({ taller_id }))];
  return [[]];
};
const conn = { query: handler, execute: handler, beginTransaction: async () => log.push(["BEGIN"]), commit: async () => log.push(["COMMIT"]), rollback: async () => log.push(["ROLLBACK"]), release() {} };
const fakePool = { query: handler, execute: handler, async getConnection() { return conn; } };
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 1, tallerId: 1, rol: "SUPERADMIN", nombre: "Mb", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("cargar demo, no duplicarlo y borrar solo lo del demo", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  let n = 0;
  const call = async (method, url, token = tok()) => {
    const r = await fetch(base + url, { method, headers: { Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.33.0.${++n}` } });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  try {
    let r = await call("POST", "/superadmin/talleres/5/demo");
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.ok(r.body.data.registros >= 20);
    assert.ok(log.some(([s]) => s === "COMMIT"));
    assert.ok(log.filter(([s]) => /^INSERT INTO (clientes|vehiculos|ordenes_trabajo|repuestos_stock|proveedores)/.test(s)).every(([, p]) => p[0] === 5), "todo se crea en el taller indicado");
    assert.ok(registros.some((x) => x.tabla === "repuestos_stock") && registros.some((x) => x.tabla === "ordenes_trabajo"));
    assert.ok(log.some(([s, p]) => /UPDATE repuestos_stock SET unidad/.test(s) && p[0] === "KG"), "incluye una garrafa en kilos");

    r = await call("GET", "/superadmin/talleres");
    assert.equal(r.body.data[0].tiene_demo, true);

    r = await call("POST", "/superadmin/talleres/5/demo");
    assert.equal(r.status, 409, "no se carga dos veces");

    // Un registro propio del cliente NO está anotado, así que nunca se borra.
    referenciado = true;
    r = await call("DELETE", "/superadmin/talleres/5/demo");
    assert.equal(r.status, 409); assert.ok(log.some(([s]) => s === "ROLLBACK"));
    assert.ok(registros.length > 0, "si falla, queda anotado para reintentar");

    referenciado = false;
    r = await call("DELETE", "/superadmin/talleres/5/demo");
    assert.equal(r.status, 200); assert.ok(r.body.data.borrados >= 20);
    assert.deepEqual(Object.keys(borradosDe).sort(), ["clientes", "lista_precios_proveedor", "ordenes_trabajo", "proveedores", "repuestos_stock", "vehiculos"]);
    assert.equal(registros.length, 0);

    r = await call("DELETE", "/superadmin/talleres/5/demo");
    assert.deepEqual(r.body.data, { borrados: 0 });
    r = await call("POST", "/superadmin/talleres/99/demo");
    assert.equal(r.status, 404);
    r = await call("POST", "/superadmin/talleres/5/demo", tok({ rol: "ADMIN" }));
    assert.equal(r.status, 403);
  } finally { server.close(); }
});
