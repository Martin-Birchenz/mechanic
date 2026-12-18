// Empleados: ficha, adelantos, liquidación con comisión y gasto en caja.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let EMP, MOVS, LIQS, EGRESOS, MO_MES, sinColumna;
const reset = () => {
  EMP = [
    { id: 1, taller_id: 4, nombre: "Jeremías", modalidad: "MIXTO", sueldo_base: "500000", comision_pct: "10", activo: 1 },
    { id: 2, taller_id: 4, nombre: "Hora", modalidad: "HORA", sueldo_base: "3000", comision_pct: "0", activo: 1 },
    { id: 3, taller_id: 9, nombre: "Ajeno", modalidad: "FIJO", sueldo_base: "1", comision_pct: "0", activo: 1 },
  ];
  MOVS = []; LIQS = []; EGRESOS = []; MO_MES = 800000; sinColumna = false;
};
reset();
let idMov = 0;
const run = async (sql, params = []) => {
  if (/CREATE TABLE/.test(sql)) return [{}];
  if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
  if (/^\s*SELECT \* FROM empleados WHERE id = \? AND taller_id = \?/.test(sql)) return [EMP.filter((e) => e.id === params[0] && e.taller_id === params[1])];
  if (/FROM empleados e WHERE e.taller_id/.test(sql)) return [EMP.filter((e) => e.taller_id === params[0]).map((e) => ({ ...e, a_descontar: 0 }))];
  if (/^\s*INSERT INTO empleados /.test(sql)) { EMP.push({ id: 10, taller_id: params[0], nombre: params[1], modalidad: params[5], sueldo_base: params[6], comision_pct: params[7], activo: 1 }); return [{ insertId: 10 }]; }
  if (/^\s*UPDATE empleados SET/.test(sql)) return [{ affectedRows: 1 }];
  if (/INSERT INTO empleado_movimientos/.test(sql)) { MOVS.push({ id: ++idMov, taller_id: params[0], empleado_id: params[1], tipo: params[2], monto: params[3], concepto: params[4], fecha: params[5] || "2026-12-10", liquidacion_id: null }); return [{ insertId: idMov }]; }
  if (/SELECT \* FROM empleado_movimientos WHERE empleado_id = \? AND taller_id = \? AND liquidacion_id IS NULL/.test(sql)) return [MOVS.filter((m) => m.empleado_id === params[0] && m.liquidacion_id === null)];
  if (/DELETE FROM empleado_movimientos/.test(sql)) { const i = MOVS.findIndex((m) => m.id === Number(params[0]) && m.liquidacion_id === null); if (i >= 0) MOVS.splice(i, 1); return [{ affectedRows: i >= 0 ? 1 : 0 }]; }
  if (/FROM ordenes_trabajo/.test(sql) && /SUM\(total_mano_obra\)/.test(sql)) { if (sinColumna) throw Object.assign(new Error("x"), { code: "ER_BAD_FIELD_ERROR" }); return [[{ mo: MO_MES, n: 5 }]]; }
  if (/FROM empleado_liquidaciones WHERE empleado_id = \? AND periodo/.test(sql)) return [LIQS.filter((l) => l.empleado_id === params[0] && l.periodo === params[1])];
  if (/INSERT INTO empleado_liquidaciones/.test(sql)) { LIQS.push({ id: 77, empleado_id: params[1], periodo: params[2], total: params[7] }); return [{ insertId: 77 }]; }
  if (/UPDATE empleado_movimientos SET liquidacion_id/.test(sql)) { for (const m of MOVS) if (params[1].includes(m.id)) m.liquidacion_id = params[0]; return [{ affectedRows: 1 }]; }
  if (/INSERT INTO egresos_caja/.test(sql)) { EGRESOS.push(params); return [{ insertId: 1 }]; }
  if (/^\s*UPDATE ordenes_trabajo SET empleado_id/.test(sql)) { if (sinColumna) throw Object.assign(new Error("x"), { code: "ER_BAD_FIELD_ERROR" }); return [{ affectedRows: params[1] === 404 ? 0 : 1 }]; }
  return [[]];
};
const conn = { beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release() {}, query: run };
const pool = { query: run, execute: async () => [[]], getConnection: async () => conn };
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: pool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (rol = "ADMIN") => jwt.sign({ userId: 7, tallerId: 4, rol, nombre: "D" }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("empleados y liquidación", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/gestion`;
  let n = 0;
  const call = async (method, url, body, rol) => {
    const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok(rol)}`, "X-Forwarded-For": `172.29.0.${++n}` }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 25));
    return { status: r.status, body: j };
  };
  try {
    // permisos y listado por taller
    assert.equal((await call("GET", "/empleados", null, "MECANICO")).status, 403);
    let r = await call("GET", "/empleados");
    assert.equal(r.status, 200); assert.deepEqual(r.body.data.map((e) => e.nombre), ["Jeremías", "Hora"], "no ve empleados de otro taller");

    // alta y validaciones
    assert.equal((await call("POST", "/empleados", { nombre: "A" })).status, 400);
    assert.equal((await call("POST", "/empleados", { nombre: "Nuevo", modalidad: "RARA" })).status, 400);
    assert.equal((await call("POST", "/empleados", { nombre: "Nuevo", comision_pct: 150 })).status, 400);
    assert.equal((await call("POST", "/empleados", { nombre: "Nuevo", modalidad: "COMISION", comision_pct: 12.5 })).status, 201);
    assert.equal((await call("GET", "/empleados/3/movimientos")).status, 404, "empleado de otro taller");

    // adelanto desde la caja + otro adelanto + premio
    assert.equal((await call("POST", "/empleados/1/movimientos", { tipo: "ADELANTO", monto: 100000, desde_caja: true })).status, 201);
    assert.equal(EGRESOS.length, 1); assert.equal(EGRESOS[0][1], "Adelanto a Jeremías");
    assert.equal((await call("POST", "/empleados/1/movimientos", { tipo: "CONSUMO", monto: 20000, concepto: "Aceite" })).status, 201);
    assert.equal((await call("POST", "/empleados/1/movimientos", { tipo: "PREMIO", monto: 50000 })).status, 201);
    assert.equal((await call("POST", "/empleados/1/movimientos", { tipo: "ADELANTO", monto: 0 })).status, 400);
    assert.equal((await call("POST", "/empleados/1/movimientos", { tipo: "OTRO", monto: 5 })).status, 400);

    // recibo: base 500000 + comisión 10% de 800000 = 80000 + premio 50000 - 120000 = 510000
    r = await call("GET", "/empleados/1/liquidacion?periodo=2026-12");
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.base, 500000); assert.equal(r.body.data.comision, 80000);
    assert.equal(r.body.data.premios, 50000); assert.equal(r.body.data.descuentos, 120000); assert.equal(r.body.data.total, 510000);
    assert.equal((await call("GET", "/empleados/1/liquidacion?periodo=diciembre")).status, 400);

    // por hora: 3000 x 120 horas
    r = await call("GET", "/empleados/2/liquidacion?periodo=2026-12&horas=120");
    assert.equal(r.body.data.base, 360000); assert.equal(r.body.data.total, 360000);

    // pagar: queda como gasto de sueldos y los movimientos se marcan; no se puede pagar dos veces
    EGRESOS.length = 0;
    r = await call("POST", "/empleados/1/liquidacion", { periodo: "2026-12", metodo_pago: "TRANSFERENCIA" });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.total, 510000);
    assert.equal(EGRESOS.length, 1); assert.equal(EGRESOS[0][2], 510000); assert.equal(EGRESOS[0][3], "TRANSFERENCIA");
    assert.ok(MOVS.every((m) => m.liquidacion_id === 77), "adelantos y premio quedan liquidados");
    assert.equal((await call("POST", "/empleados/1/liquidacion", { periodo: "2026-12" })).status, 409);
    assert.equal((await call("DELETE", `/empleados/1/movimientos/${MOVS[0].id}`)).status, 404, "lo liquidado no se borra");

    // adelantos más grandes que lo que corresponde: se descuenta hasta donde alcanza, el resto queda para el mes siguiente
    MOVS.length = 0; LIQS.length = 0;
    await call("POST", "/empleados/2/movimientos", { tipo: "ADELANTO", monto: 300000 });
    await call("POST", "/empleados/2/movimientos", { tipo: "ADELANTO", monto: 100000 });
    r = await call("GET", "/empleados/2/liquidacion?periodo=2026-12&horas=100");
    assert.equal(r.body.data.base, 300000); assert.equal(r.body.data.descuentos, 300000); assert.equal(r.body.data.total, 0);
    assert.equal(r.body.data.movimientos_que_quedan.length, 1);
    assert.equal((await call("POST", "/empleados/2/liquidacion", { periodo: "2026-12", horas: 100 })).status, 400, "nada para pagar");

    // mecánico en la orden; sin el script SQL avisa
    assert.equal((await call("PATCH", "/ordenes/55/mecanico", { empleado_id: 1 })).status, 200);
    assert.equal((await call("PATCH", "/ordenes/404/mecanico", { empleado_id: 1 })).status, 404);
    assert.equal((await call("PATCH", "/ordenes/55/mecanico", { empleado_id: 3 })).status, 404, "empleado de otro taller");
    sinColumna = true;
    assert.equal((await call("PATCH", "/ordenes/55/mecanico", { empleado_id: 1 })).status, 409);
    r = await call("GET", "/empleados/1/liquidacion?periodo=2026-12");
    assert.equal(r.body.data.comision, 0); assert.equal(r.body.data.sin_asignacion, true);
  } finally { server.close(); }
});
