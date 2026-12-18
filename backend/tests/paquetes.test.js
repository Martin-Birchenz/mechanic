// Paquetes de servicio: alta, edición, listado con precios del catálogo, validaciones y aislamiento por taller.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let tablasExisten = true;
const log = [];
const catalogoDelTaller4 = [10, 11, 12];
const conn = {
  async beginTransaction() { log.push("BEGIN"); },
  async commit() { log.push("COMMIT"); },
  async rollback() { log.push("ROLLBACK"); },
  release() {},
  async query(sql, params = []) {
    if (!tablasExisten && /paquetes?_servicio/.test(sql)) { const e = new Error("x"); e.code = "ER_NO_SUCH_TABLE"; throw e; }
    if (/SELECT id FROM repuestos_stock/.test(sql)) {
      log.push(["VALIDAR", params]);
      const [taller, ids] = params;
      return [taller === 4 ? ids.filter((i) => catalogoDelTaller4.includes(i)).map((id) => ({ id })) : []];
    }
    if (/SELECT id FROM paquetes_servicio/.test(sql)) return [[Number(params[0]) === 404 ? undefined : { id: Number(params[0]) }].filter(Boolean)];
    if (/INSERT INTO paquetes_servicio/.test(sql)) { log.push(["ALTA", params]); return [{ insertId: 77 }]; }
    if (/UPDATE paquetes_servicio/.test(sql)) { log.push(["RENOMBRAR", params]); return [{}]; }
    if (/DELETE FROM paquete_servicio_items/.test(sql)) { log.push(["VACIAR", params]); return [{}]; }
    if (/INSERT INTO paquete_servicio_items/.test(sql)) { log.push(["ITEMS", params[0]]); return [{}]; }
    return [[]];
  },
};
const fakePool = {
  async query(sql, params = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (!tablasExisten && /paquetes?_servicio/.test(sql)) { const e = new Error("x"); e.code = "ER_NO_SUCH_TABLE"; throw e; }
    if (/FROM paquetes_servicio p/.test(sql)) {
      log.push(["LISTAR", params]);
      return [[
        { paquete_id: 1, paquete_nombre: "Service completo", stock_item_id: 10, cantidad: 1, codigo: "MO-001", nombre: "Cambio de aceite", marca: null, tipo: "MANO_DE_OBRA", precio_venta: "20000.00", precio_costo: "0.00", stock_actual: 0 },
        { paquete_id: 1, paquete_nombre: "Service completo", stock_item_id: 11, cantidad: 2, codigo: "FIL", nombre: "Filtro", marca: "Mann", tipo: "REPUESTO", precio_venta: "13500.00", precio_costo: "8500.00", stock_actual: 20 },
        { paquete_id: 2, paquete_nombre: "Vacío", stock_item_id: null, cantidad: null, codigo: null, nombre: null },
      ]];
    }
    if (/DELETE FROM paquetes_servicio/.test(sql)) { log.push(["BORRAR", params]); return [{}]; }
    return [[]];
  },
  async execute() { return [[]]; },
  async getConnection() { return conn; },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "Diego", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("paquetes de servicio", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (method, url, body, token = tok()) => {
    const r = await fetch(base + "/api/gestion" + url, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.33.0.${++n}` }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 60));
    return { status: r.status, body: j };
  };
  try {
    // Listado: agrupa por paquete, toma precios del catálogo, no inventa ítems en paquetes vacíos
    let r = await call("GET", "/paquetes", undefined, tok({ rol: "MECANICO" }));
    assert.equal(r.status, 200);
    assert.equal(r.body.data.length, 2);
    assert.equal(r.body.data[0].items.length, 2);
    assert.equal(r.body.data[0].items[1].precio_venta, 13500);
    assert.equal(r.body.data[0].items[1].cantidad, 2);
    assert.equal(r.body.data[1].items.length, 0);
    assert.deepEqual(log.find((x) => x[0] === "LISTAR")[1], [4]);

    // Alta
    log.length = 0;
    r = await call("POST", "/paquetes", { nombre: " Service completo ", items: [{ stock_item_id: 10, cantidad: 1 }, { stock_item_id: 11, cantidad: 2 }, { stock_item_id: 11, cantidad: 1 }] });
    assert.equal(r.status, 201);
    assert.equal(r.body.data.id, 77);
    assert.deepEqual(log.find((x) => x[0] === "ALTA")[1], [4, "Service completo"]);
    assert.deepEqual(log.find((x) => x[0] === "ITEMS")[1], [[77, 10, 1], [77, 11, 3]]); // repetidos se suman
    assert.deepEqual(log.filter((x) => typeof x === "string"), ["BEGIN", "COMMIT"]);

    // Ítem de otro taller o inexistente: se rechaza y no se guarda nada
    log.length = 0;
    r = await call("POST", "/paquetes", { nombre: "Raro", items: [{ stock_item_id: 999, cantidad: 1 }] });
    assert.equal(r.status, 400);
    assert.ok(log.includes("ROLLBACK"));
    assert.ok(!log.some((x) => Array.isArray(x) && x[0] === "ALTA"));
    r = await call("POST", "/paquetes", { nombre: "Raro", items: [{ stock_item_id: 10, cantidad: 1 }] }, tok({ tallerId: 9 }));
    assert.equal(r.status, 400);

    // Validaciones de forma
    for (const body of [
      { nombre: "", items: [{ stock_item_id: 10, cantidad: 1 }] },
      { nombre: "X", items: [] },
      { nombre: "X" },
      { nombre: "X", items: [{ stock_item_id: 10, cantidad: 0 }] },
      { nombre: "X", items: [{ stock_item_id: 10, cantidad: 1.2345 }] },
      { nombre: "X", items: [{ stock_item_id: "abc", cantidad: 1 }] },
      { nombre: "X".repeat(121), items: [{ stock_item_id: 10, cantidad: 1 }] },
    ]) assert.equal((await call("POST", "/paquetes", body)).status, 400, JSON.stringify(body).slice(0, 60));

    // Líquidos: se aceptan decimales (4,5 L de aceite, 1,1 L) y se suman bien
    log.length = 0;
    r = await call("POST", "/paquetes", { nombre: "Aceite", items: [{ stock_item_id: 10, cantidad: 4.5 }, { stock_item_id: 11, cantidad: 1.1 }] });
    assert.equal(r.status, 201, JSON.stringify(r.body));

    // Edición: reemplaza ítems y nombre; paquete ajeno/inexistente 404
    log.length = 0;
    r = await call("PUT", "/paquetes/5", { nombre: "Service chico", items: [{ stock_item_id: 12, cantidad: 1 }] });
    assert.equal(r.status, 200);
    assert.deepEqual(log.find((x) => x[0] === "RENOMBRAR")[1], ["Service chico", 5]);
    assert.deepEqual(log.find((x) => x[0] === "VACIAR")[1], [5]);
    assert.equal((await call("PUT", "/paquetes/404", { nombre: "X", items: [{ stock_item_id: 10, cantidad: 1 }] })).status, 404);

    // Baja y permisos
    log.length = 0;
    assert.equal((await call("DELETE", "/paquetes/5")).status, 200);
    assert.deepEqual(log.find((x) => x[0] === "BORRAR")[1], ["5", 4]);
    for (const [m, u] of [["POST", "/paquetes"], ["PUT", "/paquetes/5"], ["DELETE", "/paquetes/5"]]) {
      assert.equal((await call(m, u, { nombre: "X", items: [{ stock_item_id: 10, cantidad: 1 }] }, tok({ rol: "MECANICO" }))).status, 403, m);
    }

    // Sin las tablas: el listado devuelve vacío y el alta explica qué falta
    tablasExisten = false;
    r = await call("GET", "/paquetes");
    assert.equal(r.status, 200); assert.deepEqual(r.body.data, []);
    r = await call("POST", "/paquetes", { nombre: "X", items: [{ stock_item_id: 10, cantidad: 1 }] });
    assert.equal(r.status, 503);
  } finally { server.close(); }
});
