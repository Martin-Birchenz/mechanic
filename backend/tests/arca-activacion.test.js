// Activación de la facturación por el propio taller: prueba antes de activar y no deja usar un CUIT ajeno.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
delete process.env.ARCA_SIMULAR;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

const PROPIO = "20123456786", AJENO = "30500010912", GESTOCAR = "27451689482";
let T, TR, pasos, llamadas;
const reset = () => {
  T = { 4: { id: 4, nombre: "Fischer", cuit: PROPIO, condicion_iva: "MONOTRIBUTO", pto_vta: 3, arca_ambiente: "HOMO" }, 9: { id: 9, nombre: "Otro", cuit: "30-50001091-2", arca_ambiente: "PROD" } };
  TR = { 4: "COMPLETO" };
  pasos = [1, 2, 3, 4].map(() => ({ nombre: "x", ok: true }));
  llamadas = [];
};
const query = async (sql, p = []) => {
  if (/SELECT id FROM talleres WHERE id <> \?/.test(sql)) return [Object.values(T).filter((t) => t.id !== p[0] && String(t.cuit).replace(/\D/g, "") === p[1])];
  if (/SELECT estado FROM taller_tramites/.test(sql)) return [TR[p[0]] ? [{ estado: TR[p[0]] }] : []];
  if (/^SELECT .*FROM talleres WHERE id = \?/s.test(sql)) return [T[p[0]] ? [T[p[0]]] : []];
  if (/SET arca_ambiente = 'HOMO'/.test(sql)) { T[p[0]].arca_ambiente = "HOMO"; return [{ affectedRows: 1 }]; }
  if (/SET arca_ambiente = 'PROD'/.test(sql)) { const ok = T[p[0]].cuit === p[1]; if (ok) T[p[0]].arca_ambiente = "PROD"; return [{ affectedRows: ok ? 1 : 0 }]; }
  if (/SET estado = 'ACTIVO'/.test(sql)) { TR[p[0]] = "ACTIVO"; return [{ affectedRows: 1 }]; }
  if (/SET estado = 'COMPLETO'/.test(sql)) { if (TR[p[0]] === "ACTIVO") TR[p[0]] = "COMPLETO"; return [{}]; }
  if (/INSERT INTO taller_tramites/.test(sql)) { TR[p[0]] = p[2]; return [{}]; }
  if (/UPDATE talleres SET cuit/.test(sql)) { T[p[3]].cuit = p[0]; return [{}]; }
  if (/UPDATE talleres\s+SET nombre/.test(sql)) { const t = T[p[p.length - 1]]; t.cuit = p[7] ?? t.cuit; return [{}]; }
  return [[]];
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { query, execute: query } };
const arcaWs = require(path.join(BACKEND, "src/services/arca.ws"));
arcaWs.diagnosticar = async (a) => { llamadas.push(a); return pasos; };
const app = require(path.join(BACKEND, "src/app"));

let n = 0;
async function call(method, url, body, rol = "ADMIN") {
  const token = jwt.sign({ userId: 7, tallerId: 4, rol, nombre: "G" }, process.env.JWT_SECRET, { expiresIn: "1h" });
  const server = app.listen(0);
  try {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/gestion${url}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.50.0.${++n}` }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  } finally { server.close(); }
}
const activar = (body = { confirmo: true }, rol) => call("POST", "/tramites/FACTURACION/activar", body, rol);
const falla = (detalle) => { pasos = [{ ok: true }, { ok: true }, { ok: true }, { ok: false, detalle }]; };
const datos = (cuit) => ({ datos: { razon_social: "Fischer", cuit, condicion_iva: "MONOTRIBUTO", domicilio_fiscal: "Calle 1", pto_vta: "3", pto_vta_creado: true, delegacion_hecha: true } });

test("si ARCA responde bien, pasa a producción", async () => {
  reset();
  const r = await activar();
  assert.equal(r.status, 200); assert.equal(r.body.data.ok, true);
  assert.equal(T[4].arca_ambiente, "PROD"); assert.equal(TR[4], "ACTIVO");
  assert.deepEqual([llamadas[0].ambiente, llamadas[0].cuit, llamadas[0].cbteTipo], ["PROD", PROPIO, 11]);
});

test("si algo falla no activa y explica qué paso revisar", async () => {
  reset();
  falla("ARCA: 600: ValidacionDeToken: No aparecio CUIT en lista de relaciones");
  let r = await activar();
  assert.equal(r.body.data.ok, false); assert.match(r.body.data.mensaje, /paso 3/);
  falla("ARCA: 11002: El punto de venta no se encuentra habilitado");
  r = await activar();
  assert.match(r.body.data.mensaje, /paso 2/);
  pasos = [{ ok: false, detalle: "Faltan ARCA_PROD_CERT_B64" }];
  r = await activar();
  assert.doesNotMatch(r.body.data.mensaje, /CERT/, "no muestra detalles del servidor");
  assert.equal(T[4].arca_ambiente, "HOMO"); assert.equal(TR[4], "COMPLETO");
});

test("no activa sin confirmar, sin datos completos ni siendo mecánico", async () => {
  reset();
  assert.equal((await activar({})).status, 400);
  assert.equal((await activar({ confirmo: true }, "MECANICO")).status, 403);
  TR[4] = "PENDIENTE";
  assert.equal((await activar()).status, 400);
  assert.equal(llamadas.length, 0); assert.equal(T[4].arca_ambiente, "HOMO");
});

test("no se puede facturar con el CUIT de otro taller ni con el de GestoCar", async () => {
  for (const cuit of [AJENO, GESTOCAR]) {
    reset();
    T[4].cuit = cuit;
    assert.equal((await activar()).status, 409);
    reset();
    T[4].arca_ambiente = "PROD";
    assert.equal((await call("PUT", "/tramites/FACTURACION", datos(cuit))).status, 409);
    assert.equal((await call("PUT", "/mi-taller", { nombre: "F", cuit })).status, 409);
    assert.equal(T[4].cuit, PROPIO); assert.equal(T[4].arca_ambiente, "PROD");
  }
});

test("cambiar el CUIT ya activo vuelve a pruebas; guardar el mismo no", async () => {
  for (const guardar of [(c) => call("PUT", "/tramites/FACTURACION", datos(c)), (c) => call("PUT", "/mi-taller", { nombre: "F", cuit: c })]) {
    reset();
    T[4].arca_ambiente = "PROD"; TR[4] = "ACTIVO";
    assert.equal((await guardar("20-12345678-6")).status, 200);
    assert.equal(T[4].arca_ambiente, "PROD"); assert.equal(TR[4], "ACTIVO");
    assert.equal((await guardar("20111111112")).status, 200);
    assert.equal(T[4].arca_ambiente, "HOMO"); assert.equal(TR[4], "COMPLETO");
  }
});
