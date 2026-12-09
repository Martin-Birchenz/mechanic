// Caja y cobros: ventas de mostrador en caja, métricas del mes, tope de cobro y Mercado Pago.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let ventasTablaExiste = true;
const consultasVentas = [];
const pagosDelDia = [
  { id: 1, orden_id: 9, monto: "100000.00", metodo_pago: "TRANSFERENCIA", notas: "Seña", created_at: "2026-12-09T13:00:00.000Z", patente: "AE609JK", cliente_nombre: "Valeria" },
];
const ventasDelDia = [
  { id: 4, descripcion: "WD-40", cliente_nombre: "Juan", patente: null, total: "7000.00", metodo_pago: "EFECTIVO", created_at: "2026-12-09T15:00:00.000Z" },
];

const fakePool = {
  async query(sql, params = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/FROM pagos p\s+INNER JOIN/.test(sql)) return [pagosDelDia];
    if (/FROM ventas_mostrador/.test(sql)) {
      consultasVentas.push({ sql, params });
      if (!ventasTablaExiste) { const e = new Error("no table"); e.code = "ER_NO_SUCH_TABLE"; throw e; }
      if (/SUM\(total\)/.test(sql)) return [[{ total: "7000.00", cant: 1 }]];
      return [ventasDelDia];
    }
    if (/FROM pagos p\s+JOIN ordenes_trabajo/.test(sql)) return [[{ total_ingresos: "100000.00", cant_cobros: 1 }]];
    if (/FROM egresos_caja/.test(sql)) return [[{ total_egresos: "15000.00" }]];
    if (/FROM ordenes_trabajo\s+WHERE taller_id/.test(sql)) return [[{ cant_ordenes: 3, ticket_promedio: "100000" }]];
    return [[]];
  },
  async execute() { return [[]]; },
  async getConnection() { return { release() {}, query: async () => [[]] }; },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };

// Repositorio de órdenes simulado: se prueba la regla de cobro, no el SQL.
const otRepository = require(path.join(BACKEND, "src/repositories/ot.repository"));
let saldo = 50000;
const cobrosGuardados = [];
otRepository.findById = async (t, id) => (id === 404 ? null : { id, estado: "LISTO", saldo_pendiente: saldo, total_pagado: 0 });
otRepository.registrarPago = async (t, id, data) => { cobrosGuardados.push(data); saldo -= data.monto; return cobrosGuardados.length; };

const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "Diego", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

let fails = 0;
const fallidas = [];
const check = (name, cond, extra = "") => {
  if (!cond) { fails += 1; fallidas.push(name); }
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra !== "" ? "  -> " + extra : ""}`);
};
const esperar = () => new Promise((r) => setTimeout(r, 60));

async function main() {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (method, url, { token = tok(), body } = {}) => {
    const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.30.0.${++n}` }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    await esperar();
    return { status: r.status, body: j };
  };

  console.log("\n== Caja del día ==");
  let r = await call("GET", "/api/gestion/pagos?fecha=2026-12-09");
  check("responde 200", r.status === 200, r.status);
  check("trae el cobro de la orden y la venta de mostrador", r.body.data.length === 2);
  check("la venta de mostrador aparece como ingreso (id vm-4, monto, método)", r.body.data.some((x) => x.id === "vm-4" && Number(x.monto) === 7000 && x.metodo_pago === "EFECTIVO" && x.orden_id === null));
  check("ordenados del más nuevo al más viejo", r.body.data[0].id === "vm-4" && r.body.data[1].id === 1);
  const q = consultasVentas[consultasVentas.length - 1];
  check("solo ventas al contado, del taller y de la fecha pedida", /CONTADO/.test(q.sql) && q.params[0] === 4 && q.params[1] === "2026-12-09");
  ventasTablaExiste = false;
  r = await call("GET", "/api/gestion/pagos?fecha=2026-12-09");
  check("si la tabla de ventas no existe, la caja igual muestra los cobros", r.status === 200 && r.body.data.length === 1);
  ventasTablaExiste = true;

  console.log("\n== Acumulado del mes ==");
  r = await call("GET", "/api/gestion/metricas?mes=2026-12");
  check("los ingresos del mes suman cobros y ventas de mostrador", r.status === 200 && r.body.data.total_ingresos === 107000, r.body.data?.total_ingresos);
  check("el balance descuenta los egresos", r.body.data.balance_neto === 92000, r.body.data?.balance_neto);

  console.log("\n== Cobro de una orden ==");
  r = await call("POST", "/api/ordenes/5/pagos", { body: { monto: 60000, metodo_pago: "EFECTIVO" } });
  check("no deja cobrar más que el saldo (400)", r.status === 400 && /supera el saldo/.test(r.body.message || ""), `${r.status} ${r.body.message}`);
  check("y no se guardó nada", cobrosGuardados.length === 0);
  r = await call("POST", "/api/ordenes/5/pagos", { body: { monto: 20000, metodo_pago: "MERCADO_PAGO" } });
  check("acepta Mercado Pago como medio de cobro (201)", r.status === 201 && cobrosGuardados[0]?.metodo_pago === "MERCADO_PAGO", r.status);
  r = await call("POST", "/api/ordenes/5/pagos", { body: { monto: 30000, metodo_pago: "EFECTIVO" } });
  check("deja cobrar exactamente el saldo que queda (201)", r.status === 201 && saldo === 0, `${r.status} saldo=${saldo}`);
  r = await call("POST", "/api/ordenes/5/pagos", { body: { monto: 1, metodo_pago: "EFECTIVO" } });
  check("una orden saldada no admite más cobros (400)", r.status === 400, r.status);
  saldo = 1000;
  r = await call("POST", "/api/ordenes/5/pagos", { body: { monto: 500, metodo_pago: "BITCOIN" } });
  check("medio de pago inválido rechazado (400)", r.status === 400, r.status);
  r = await call("POST", "/api/ordenes/5/pagos", { body: { monto: 500, metodo_pago: "EFECTIVO" }, token: tok({ rol: "MECANICO" }) });
  check("el mecánico no puede cobrar (403)", r.status === 403, r.status);

  server.close();
  assert.equal(fails, 0, `Fallaron ${fails} verificaciones: ${fallidas.join(" | ")}`);
}

test("Caja y cobros", { timeout: 60000 }, async () => {
  await main();
});
