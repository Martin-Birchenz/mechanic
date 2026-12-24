// Facturar una venta de mostrador: usa el mismo motor que las órdenes (aquí en modo de prueba).
process.env.ARCA_SIMULAR = "true";
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

const VENTAS = [
  { id: 1, taller_id: 5, codigo: "APB-12", cliente_nombre: "Juan", descripcion: "Aceite 10W40", cantidad: 2, total: 18000 },
  { id: 2, taller_id: 5, codigo: null, cliente_nombre: "Ana", descripcion: "Filtro", cantidad: 1, total: 3000 },
  { id: 3, taller_id: 9, codigo: null, cliente_nombre: "Ajeno", descripcion: "De otro taller", cantidad: 1, total: 100 },
];
const COMP = [];
const fakePool = {
  async query(sql, params = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/FROM talleres\s+WHERE id = \?/.test(sql)) return [[{ id: params[0], nombre: "F", cuit: "20111111111", condicion_iva: "MONO", pto_vta: 1, arca_ambiente: "HOMO" }]];
    if (/COALESCE\(MAX\(cbte_nro\)/.test(sql)) return [[{ ultimo_nro: COMP.length }]];
    let m;
    if ((m = sql.match(/FROM comprobantes_arca\s+WHERE taller_id = \? AND (orden_id|venta_mostrador_id) = \? AND \(estado = 'APROBADO'/))) {
      const f = COMP.find((c) => c.taller_id === params[0] && c[m[1]] === params[1]);
      return [f ? [f] : []];
    }
    if (/FROM comprobantes_arca\s+WHERE taller_id = \? AND \(estado = 'APROBADO'.*AND venta_mostrador_id IN/s.test(sql)) {
      return [COMP.filter((c) => c.taller_id === params[0] && params[1].includes(c.venta_mostrador_id))];
    }
    if (/INSERT INTO comprobantes_arca/.test(sql)) {
      const [taller_id, orden_id, venta_mostrador_id, cbte_tipo, pto_vta, cbte_nro, , , importe_total, , , cae, cae_vto, estado] = params;
      COMP.push({ id: 100 + COMP.length, taller_id, orden_id, venta_mostrador_id, cbte_tipo, pto_vta, cbte_nro, importe_total, cae, cae_vto, estado, detalle: params[params.length - 1] });
      return [{ insertId: 100 + COMP.length - 1 }];
    }
    if (/FROM ventas_mostrador WHERE id = \? AND taller_id = \?/.test(sql)) return [VENTAS.filter((v) => v.id === params[0] && v.taller_id === params[1])];
    if (/FROM ventas_mostrador WHERE taller_id = \?/.test(sql)) return [VENTAS.filter((v) => v.taller_id === params[0])];
    return [[]];
  },
  async execute() { return [[]]; },
  async getConnection() { throw new Error("no se usa"); },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 5, rol: "ADMIN", nombre: "Gonza", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("facturar venta de mostrador", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (method, url, body, token = tok()) => {
    const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.27.0.${++n}` }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 40));
    return { status: r.status, body: j };
  };
  try {
    let r = await call("GET", "/api/gestion/ventas-mostrador");
    assert.equal(r.body.data.length, 2); assert.ok(r.body.data.every((v) => v.comprobante_arca === null));

    r = await call("POST", "/api/gestion/ventas-mostrador/1/facturar-arca", { cbte_tipo: 11, doc_tipo: 99, doc_nro: "0" });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.importe_total, 18000);
    assert.equal(r.body.data.simulado, true);
    assert.equal(COMP[0].venta_mostrador_id, 1); assert.equal(COMP[0].orden_id, null);
    assert.equal(COMP[0].taller_id, 5);
    assert.deepEqual(JSON.parse(COMP[0].detalle), [{ codigo: "APB-12", descripcion: "Aceite 10W40", cantidad: 2, subtotal: 18000 }]);

    r = await call("GET", "/api/gestion/ventas-mostrador");
    const v1 = r.body.data.find((v) => v.id === 1); const v2 = r.body.data.find((v) => v.id === 2);
    assert.equal(v1.comprobante_arca.importe_total, 18000); assert.ok(v1.comprobante_arca.numero); assert.equal(v2.comprobante_arca, null);

    assert.equal((await call("POST", "/api/gestion/ventas-mostrador/1/facturar-arca", {})).status, 409, "no se factura dos veces");
    assert.equal((await call("POST", "/api/gestion/ventas-mostrador/3/facturar-arca", {})).status, 404, "venta de otro taller");
    assert.equal((await call("POST", "/api/gestion/ventas-mostrador/abc/facturar-arca", {})).status, 400);
    assert.equal((await call("POST", "/api/gestion/ventas-mostrador/2/facturar-arca", {}, tok({ rol: "MECANICO" }))).status, 403);
    assert.equal(COMP.length, 1);
  } finally { server.close(); }
});
