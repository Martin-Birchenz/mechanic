// Un código (interno o de barras) solo puede ser de un artículo: crear, editar y reporte.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let STOCK; let escrituras;
const reset = () => {
  STOCK = [
    { id: 1, taller_id: 4, codigo: "APB-12", codigos_alternativos: "7791111, 7792222", nombre: "Filtro aceite", marca: "Mann", stock_actual: 3 },
    { id: 2, taller_id: 4, codigo: "ZZ9", codigos_alternativos: null, nombre: "Bujía", marca: null, stock_actual: 1 },
    { id: 3, taller_id: 9, codigo: "OTRO", codigos_alternativos: "5550000", nombre: "De otro taller", marca: null, stock_actual: 1 },
  ];
  escrituras = [];
};
reset();
const pool = {
  async query(sql, params = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/^\s*SELECT .* FROM repuestos_stock WHERE id = \? AND taller_id = \?/s.test(sql)) return [STOCK.filter((s) => s.id === Number(params[0]) && s.taller_id === params[1])];
    if (/^\s*SELECT .* FROM repuestos_stock WHERE taller_id = \?/s.test(sql)) return [STOCK.filter((s) => s.taller_id === params[0])];
    if (/^\s*INSERT INTO repuestos_stock/.test(sql)) { escrituras.push(["INSERT", params]); return [{ insertId: 50 }]; }
    if (/^\s*UPDATE repuestos_stock/.test(sql)) { escrituras.push(["UPDATE", sql, params]); return [{ affectedRows: 1 }]; }
    return [[]];
  },
  async execute() { return [[]]; },
  async getConnection() { throw new Error("no se usa"); },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: pool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (rol = "ADMIN") => jwt.sign({ userId: 7, tallerId: 4, rol, nombre: "D" }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("códigos sin duplicados", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/gestion`;
  let n = 0;
  const call = async (method, url, body, rol) => {
    const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok(rol)}`, "X-Forwarded-For": `172.27.0.${++n}` }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 30));
    return { status: r.status, body: j };
  };
  try {
    // crear
    let r = await call("POST", "/stock", { nombre: "Nuevo", codigo: "APB 12" });
    assert.equal(r.status, 409, "mismo código aunque cambie guion/espacio/mayúsculas");
    assert.match(JSON.stringify(r.body), /Filtro aceite/);
    r = await call("POST", "/stock", { nombre: "Nuevo", codigo: "N1", codigos_alternativos: "7792222" });
    assert.equal(r.status, 409, "barras que ya es de otro artículo");
    assert.equal(escrituras.length, 0, "no se guardó nada");
    r = await call("POST", "/stock", { nombre: "Nuevo", codigo: "N1", codigos_alternativos: "8880001" });
    assert.equal(r.status, 201);
    r = await call("POST", "/stock", { nombre: "Nuevo", codigo: "OTRO", codigos_alternativos: "5550000" });
    assert.equal(r.status, 201, "los códigos de otro taller no cuentan");

    // editar
    escrituras = [];
    r = await call("PATCH", "/stock/2", { codigos_alternativos: "7791111" });
    assert.equal(r.status, 409);
    assert.equal(escrituras.length, 0);
    r = await call("PATCH", "/stock/2", { codigo: "APB12" });
    assert.equal(r.status, 409);
    r = await call("PATCH", "/stock/1", { codigos_alternativos: "7791111, 7792222, 4440001" });
    assert.equal(r.status, 200, "sus propios códigos no chocan consigo mismo");
    r = await call("PATCH", "/stock/2", { precio_venta: 99 });
    assert.equal(r.status, 200, "editar otras cosas no se controla");

    // reporte
    STOCK.push({ id: 4, taller_id: 4, codigo: "ZZ-9", codigos_alternativos: "7791111", nombre: "Bujía repetida", marca: "NGK", stock_actual: 0 });
    r = await call("GET", "/stock/codigos-repetidos");
    assert.equal(r.status, 200);
    const cods = r.body.data.map((g) => g.codigo.toLowerCase()).sort();
    assert.deepEqual(cods, ["7791111", "zz9"]);
    assert.ok(r.body.data.every((g) => g.articulos.length === 2));
    assert.equal((await call("GET", "/stock/codigos-repetidos", null, "MECANICO")).status, 403);
  } finally { server.close(); }
});
