// Unir las listas sin proveedor (por marca) con un proveedor de la agenda.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

const LISTA = [
  { id: 1, taller_id: 5, proveedor: null, proveedor_id: null, marca: "MOTUL", iva_incluido: null },
  { id: 2, taller_id: 5, proveedor: null, proveedor_id: null, marca: "MOTUL", iva_incluido: null },
  { id: 3, taller_id: 5, proveedor: null, proveedor_id: null, marca: "IPONE", iva_incluido: null },
  { id: 4, taller_id: 9, proveedor: null, proveedor_id: null, marca: "MOTUL", iva_incluido: null },
  { id: 5, taller_id: 5, proveedor: "Otro", proveedor_id: 7, marca: "MOTUL", iva_incluido: 1 },
];
const PROVS = [{ id: 1, taller_id: 5, nombre: "Lubricentro Sur" }, { id: 2, taller_id: 9, nombre: "Ajeno" }];
let duplicar = false;
const fakePool = {
  async getConnection() { throw new Error("no se usa"); },
  async execute() { return [[]]; },
  async query(sql, params = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/FROM proveedores WHERE id = \? AND taller_id = \?/.test(sql)) return [[PROVS.find((p) => p.id === params[0] && p.taller_id === params[1])].filter(Boolean)];
    if (/^UPDATE lista_precios_proveedor/.test(sql)) {
      if (!/taller_id = \? AND proveedor IS NULL AND marca = \?/.test(sql)) throw new Error("falta filtro: " + sql);
      if (duplicar) throw Object.assign(new Error("dup"), { code: "ER_DUP_ENTRY" });
      const [provId, provNombre, ...resto] = params;
      const conIva = /iva_incluido = \?/.test(sql);
      const iva = conIva ? resto[0] : undefined;
      const [taller, marca] = conIva ? resto.slice(1) : resto;
      let n = 0;
      for (const l of LISTA) if (l.taller_id === taller && l.proveedor === null && l.marca === marca) { l.proveedor_id = provId; l.proveedor = provNombre; if (conIva) l.iva_incluido = iva; n++; }
      return [{ affectedRows: n }];
    }
    return [[]];
  },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 5, rol: "ADMIN", nombre: "Gonza", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("asignar proveedor a las líneas sin proveedor de una marca", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (body, token = tok()) => {
    const r = await fetch(base + "/api/gestion/lista-precios/asignar-proveedor", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.30.0.${++n}` }, body: JSON.stringify(body) });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 40));
    return { status: r.status, body: j };
  };
  try {
    let r = await call({ proveedor_id: 1, marca: "MOTUL", iva_incluido: false });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.actualizadas, 2);
    assert.deepEqual(LISTA.filter((l) => l.proveedor === "Lubricentro Sur").map((l) => [l.id, l.iva_incluido]), [[1, 0], [2, 0]]);
    // No toca otras marcas, otros talleres ni líneas que ya tenían proveedor.
    assert.equal(LISTA[2].proveedor, null);
    assert.equal(LISTA[3].proveedor, null);
    assert.equal(LISTA[4].proveedor, "Otro");

    r = await call({ proveedor_id: 1, marca: "IPONE" }); // sin decir IVA: no lo cambia
    assert.equal(r.body.data.actualizadas, 1);
    assert.equal(LISTA[2].iva_incluido, null);

    assert.equal((await call({ proveedor_id: 2, marca: "MOTUL" })).status, 404); // proveedor de otro taller
    assert.equal((await call({ marca: "MOTUL" })).status, 400);
    assert.equal((await call({ proveedor_id: 1 })).status, 400);
    assert.equal((await call({ proveedor_id: 1, marca: "X", iva_incluido: "si" })).status, 400);
    assert.equal((await call({ proveedor_id: 1, marca: "MOTUL" }, tok({ rol: "MECANICO" }))).status, 403);
    duplicar = true;
    assert.equal((await call({ proveedor_id: 1, marca: "MOTUL" })).status, 409);
  } finally { server.close(); }
});
