// Abono del taller: estado, registro de pagos que corre el vencimiento, permisos. Nunca bloquea.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let ABONO = {}, PAGOS = [];
const run = async (sql, p = []) => {
  if (/CREATE TABLE/.test(sql)) return [{}];
  if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
  if (/SELECT id FROM talleres WHERE id/.test(sql)) return [[p[0] === 4 || p[0] === 9 ? { id: p[0] } : undefined]];
  if (/SELECT monto, vence, activo FROM taller_abono/.test(sql)) return [[ABONO[p[0]]]];
  if (/SELECT vence FROM taller_abono/.test(sql)) return [[ABONO[p[0]]]];
  if (/FROM talleres t LEFT JOIN taller_abono/.test(sql)) return [[
    { id: 4, nombre: "Fischer", monto: 50000, vence: ABONO[4]?.vence ?? null, activo: ABONO[4] ? 1 : null, notas: null, ultimo_pago: null },
    { id: 9, nombre: "Otro", monto: null, vence: null, activo: null, notas: null, ultimo_pago: null },
  ]];
  if (/INSERT INTO taller_abono_pagos/.test(sql)) { PAGOS.push(p); return [{ insertId: 1 }]; }
  if (/INSERT INTO taller_abono \(taller_id, monto, vence, activo, notas\)/.test(sql)) { ABONO[p[0]] = { monto: p[1], vence: p[2], activo: p[3] }; return [{}]; }
  if (/INSERT INTO taller_abono \(taller_id, monto, vence, activo\)/.test(sql)) { ABONO[p[0]] = { monto: p[1], vence: p[2], activo: 1 }; return [{}]; }
  if (/FROM taller_abono_pagos WHERE taller_id = \? ORDER BY fecha DESC, id DESC LIMIT 60/.test(sql) && /vence_nuevo FROM/.test(sql)) return [PAGOS.filter((x) => x[0] === p[0]).map((x, i) => ({ id: i + 1, fecha: x[1], monto: x[2], metodo: x[3], meses: x[4], vence_nuevo: x[6] }))];
  if (/FROM taller_abono_pagos WHERE/.test(sql)) return [PAGOS.map((x, i) => ({ id: i + 1, fecha: x[1], monto: x[2], metodo: x[3], meses: x[4], vence_anterior: x[5], vence_nuevo: x[6], nota: x[7] }))];
  return [[]];
};
const conn = { beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release() {}, query: run };
const pool = { query: run, execute: async () => [[]], getConnection: async () => conn };
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: pool };
const app = require(path.join(BACKEND, "src/app"));
const { calcularEstado, sumarMeses } = require(path.join(BACKEND, "src/controllers/abono.controller"));
const tok = (rol, tallerId = 4) => jwt.sign({ userId: 7, tallerId, rol, nombre: "D" }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("estado y fechas", () => {
  assert.equal(calcularEstado({ vence: "2026-12-30", activo: 1 }, "2026-12-18").estado, "AL_DIA");
  assert.equal(calcularEstado({ vence: "2026-12-22", activo: 1 }, "2026-12-18").estado, "POR_VENCER");
  assert.equal(calcularEstado({ vence: "2026-12-18", activo: 1 }, "2026-12-18").estado, "POR_VENCER");
  const v = calcularEstado({ vence: "2026-12-10", activo: 1 }, "2026-12-18");
  assert.equal(v.estado, "VENCIDO"); assert.equal(v.dias, -8);
  assert.equal(calcularEstado(undefined).estado, "SIN_ABONO");
  assert.equal(calcularEstado({ vence: "2026-12-10", activo: 0 }).estado, "SIN_ABONO");
  assert.equal(sumarMeses("2026-01-31", 1), "2026-02-28");
  assert.equal(sumarMeses("2026-12-15", 1), "2027-01-15");
  assert.equal(sumarMeses("2026-12-15", 13), "2028-01-15");
});

test("abono: consola, pagos y aviso al taller", async () => {
  ABONO = {}; PAGOS = [];
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  let n = 0;
  const call = async (method, url, body, rol = "SUPERADMIN") => {
    const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok(rol)}`, "X-Forwarded-For": `172.30.0.${++n}` }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 25));
    return { status: r.status, body: j };
  };
  try {
    assert.equal((await call("GET", "/superadmin/abonos", null, "ADMIN")).status, 403, "solo superadmin");
    assert.equal((await call("POST", "/superadmin/abonos/4/pagos", { monto: 1 }, "ADMIN")).status, 403);
    assert.equal((await call("GET", "/gestion/mi-abono", null, "MECANICO")).status, 403);

    let r = await call("GET", "/gestion/mi-abono", null, "ADMIN");
    assert.equal(r.body.data.estado, "SIN_ABONO");

    assert.equal((await call("POST", "/superadmin/abonos/4/pagos", { monto: 0 })).status, 400);
    assert.equal((await call("POST", "/superadmin/abonos/4/pagos", { monto: 5, metodo: "CHEQUE" })).status, 400);
    assert.equal((await call("POST", "/superadmin/abonos/4/pagos", { monto: 5, meses: 0 })).status, 400);
    assert.equal((await call("POST", "/superadmin/abonos/77/pagos", { monto: 5 })).status, 404);
    assert.equal((await call("PUT", "/superadmin/abonos/4", { monto: -1 })).status, 400);

    // primer pago: arranca desde la fecha de pago
    r = await call("POST", "/superadmin/abonos/4/pagos", { monto: 50000, fecha: "2026-12-10", metodo: "TRANSFERENCIA" });
    assert.equal(r.status, 201, JSON.stringify(r.body)); assert.equal(r.body.data.vence, "2027-01-10");
    // segundo: suma desde el vencimiento actual (2 meses)
    r = await call("POST", "/superadmin/abonos/4/pagos", { monto: 100000, meses: 2, fecha: "2026-12-11", metodo: "EFECTIVO" });
    assert.equal(r.body.data.vence, "2027-03-10");
    assert.equal(ABONO[4].monto, 50000, "el monto mensual queda en 50000");
    r = await call("GET", "/superadmin/abonos/4/pagos");
    assert.equal(r.body.data.length, 2);

    // el admin ve solo sus pagos; el mecánico no
    assert.equal((await call("GET", "/gestion/mi-abono/pagos", null, "MECANICO")).status, 403);
    r = await call("GET", "/gestion/mi-abono/pagos", null, "ADMIN");
    assert.equal(r.status, 200); assert.equal(r.body.data.length, 2); assert.equal(r.body.data[0].vence_nuevo !== undefined, true);

    // vencido: avisa pero el taller sigue pudiendo usar el sistema
    ABONO[4].vence = "2020-01-01";
    r = await call("GET", "/gestion/mi-abono", null, "ADMIN");
    assert.equal(r.body.data.estado, "VENCIDO");
    assert.equal((await call("GET", "/gestion/metricas", null, "ADMIN")).status !== 402, true, "no se bloquea");

    r = await call("GET", "/superadmin/abonos");
    assert.deepEqual(r.body.data.map((x) => x.estado), ["VENCIDO", "SIN_ABONO"], "vencidos primero");
    assert.equal((await call("PUT", "/superadmin/abonos/4", { monto: 60000, vence: "2027-02-01" })).status, 200);
    assert.equal(ABONO[4].monto, 60000);
  } finally { server.close(); }
});
