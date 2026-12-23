// Campanita: avisos de stock bajo, solicitudes y recordatorios; cada uno es independiente.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let sinTablaSol = false, nBajos = 2, nRec = 0, nPre = 0;
const run = async (sql, p = []) => {
  if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
  if (/COUNT\(\*\) AS n FROM repuestos_stock/.test(sql)) return [[{ n: p[0] === 4 ? nBajos : 0 }]];
  if (/SELECT nombre FROM repuestos_stock/.test(sql)) return [[{ nombre: "Aceite" }, { nombre: "Filtro" }]];
  if (/FROM solicitudes_whatsapp/.test(sql)) { if (sinTablaSol) throw Object.assign(new Error("x"), { code: "ER_NO_SUCH_TABLE" }); return [[{ n: 3 }]]; }
  if (/FROM presupuestos WHERE taller_id = \? AND estado = 'PENDIENTE' AND respuesta_cliente IS NOT NULL/.test(sql)) return [[{ n: p[0] === 4 ? nPre : 0, aceptados: p[0] === 4 && nPre ? "2" : "0" }]];
  if (/FROM recordatorios_service/.test(sql)) return [[{ n: nRec }]];
  return [[]];
};
const pool = { query: run, execute: async () => [[]], getConnection: async () => ({ query: run, release() {} }) };
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: pool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (rol, tallerId = 4) => jwt.sign({ userId: 7, tallerId, rol, nombre: "D" }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("avisos", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/gestion/avisos`;
  let n = 0;
  const call = async (rol = "ADMIN", tallerId = 4) => {
    const r = await fetch(base, { headers: { Authorization: `Bearer ${tok(rol, tallerId)}`, "X-Forwarded-For": `172.32.0.${++n}` } });
    return { status: r.status, body: await r.json() };
  };
  try {
    let r = await call();
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data.map((a) => a.clave), ["stock_bajo", "solicitudes"]);
    assert.equal(r.body.data[0].titulo, "2 artículos con poco stock"); assert.equal(r.body.data[0].detalle, "Aceite, Filtro");
    nRec = 1; sinTablaSol = true;
    r = await call("MECANICO");
    assert.deepEqual(r.body.data.map((a) => a.clave), ["stock_bajo", "recordatorios"], "sin la tabla de solicitudes igual funciona");
    nPre = 3;
    const pre = (await call()).body.data.find((a) => a.clave === "presupuestos");
    assert.equal(pre.titulo, "3 presupuestos respondidos"); assert.equal(pre.detalle, "Aceptados: 2 · Rechazados: 1");
    assert.equal((await call("ADMIN", 9)).body.data.length, 1, "por taller");
  } finally { server.close(); }
});
