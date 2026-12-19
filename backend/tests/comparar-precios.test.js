// Comparar el precio de un artículo entre proveedores.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let sinCompras = false;
const fakePool = {
  async getConnection() { throw new Error("no se usa"); },
  async execute() { return [[]]; },
  async query(sql, params = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/FROM lista_precios_proveedor l WHERE l\.taller_id = \?/.test(sql)) {
      assert.equal(params[0], 5, "siempre filtra por taller");
      return [[
        { id: 1, proveedor: "Lubri Sur", marca: "MOTUL", codigo: "M1", descripcion: "Aceite 5W30 1L", presentacion: "1L", precio: "10000", iva_incluido: 0, fecha_lista: "2026-12-01" },
        { id: 2, proveedor: "Repuestos Norte", marca: "MOTUL", codigo: "M1", descripcion: "Aceite 5W30 1L", presentacion: "1L", precio: "11500", iva_incluido: 1, fecha_lista: "2026-12-05" },
        { id: 3, proveedor: "Viejo", marca: "MOTUL", codigo: "M1", descripcion: "Aceite 5W30 1L", presentacion: "1L", precio: "9000", iva_incluido: null, fecha_lista: "2026-01-05" },
      ]];
    }
    if (/FROM compras_proveedor/.test(sql)) {
      if (sinCompras) throw Object.assign(new Error("x"), { code: "ER_NO_SUCH_TABLE" });
      return [[
        { proveedor_nombre: "Lubri Sur", descripcion: "Aceite 5W30", cantidad: "4", costo_unitario: "12000", fecha: "2026-12-10" },
        { proveedor_nombre: "Lubri Sur", descripcion: "Aceite 5W30", cantidad: "2", costo_unitario: "9000", fecha: "2026-10-10" },
      ]];
    }
    return [[]];
  },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 5, rol: "ADMIN", nombre: "Gonza", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("compara con IVA parejo, ordena por precio y trae la última compra", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (q, token = tok()) => {
    const r = await fetch(`${base}/api/gestion/lista-precios/comparar?q=${encodeURIComponent(q)}`, { headers: { Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.31.0.${++n}` } });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  try {
    let r = await call("aceite 5w30");
    assert.equal(r.status, 200);
    const l = r.body.data.lineas;
    assert.deepEqual(l.map((x) => x.precio_con_iva), [9000, 11500, 12100], "ordenado de más barato a más caro");
    assert.equal(l[2].proveedor, "Lubri Sur"); assert.equal(l[2].precio, 10000, "10000 + IVA 21%");
    assert.equal(l[1].proveedor, "Repuestos Norte", "ya incluye IVA");
    assert.equal(l[0].iva_incluido, null, "IVA sin definir queda marcado");
    assert.equal(r.body.data.compras.length, 1, "una sola compra por proveedor y artículo (la más reciente)");
    assert.equal(r.body.data.compras[0].costo_unitario, 12000);

    r = await call("a"); // muy corto: no busca
    assert.deepEqual(r.body.data, { lineas: [], compras: [] });

    sinCompras = true; // sin tabla de compras igual compara
    r = await call("aceite");
    assert.equal(r.status, 200); assert.deepEqual(r.body.data.compras, []);

    r = await call("aceite", tok({ rol: "MECANICO" }));
    assert.equal(r.status, 403);
  } finally { server.close(); }
});
