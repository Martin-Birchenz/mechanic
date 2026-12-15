// Importar stock desde Excel: crea y actualiza por código, sin pisar lo que no se pidió, y sin mezclar talleres.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let STOCK;
let nextId;
let log;
let fallar;
const reset = () => {
  STOCK = [
    { id: 1, taller_id: 4, codigo: "ABC1", nombre: "Filtro viejo", marca: "WIX", tipo: "REPUESTO", stock_actual: 5, stock_minimo: 1, precio_costo: 100, precio_venta: 200 },
    { id: 2, taller_id: 9, codigo: "ABC1", nombre: "De otro taller", marca: "X", tipo: "REPUESTO", stock_actual: 7, stock_minimo: 1, precio_costo: 1, precio_venta: 2 },
  ];
  nextId = 10; log = []; fallar = false;
};
reset();
const conn = {
  async beginTransaction() { log.push("begin"); this.snap = JSON.stringify(STOCK); },
  async commit() { log.push("commit"); },
  async rollback() { log.push("rollback"); STOCK = JSON.parse(this.snap); },
  release() { log.push("release"); },
  async query(sql, params = []) {
    if (/SELECT id, codigo, codigos_alternativos FROM repuestos_stock WHERE taller_id = \? AND codigo IN/.test(sql)) {
      const [taller, codigos] = params;
      const cs = codigos.map((c) => String(c).toLowerCase());
      return [STOCK.filter((s) => s.taller_id === taller && cs.includes(String(s.codigo).toLowerCase())).map((s) => ({ id: s.id, codigo: s.codigo, codigos_alternativos: s.codigos_alternativos ?? null }))];
    }
    if (/SELECT id, codigo, codigos_alternativos, nombre, marca FROM repuestos_stock WHERE taller_id = \?/.test(sql)) {
      return [STOCK.filter((s) => s.taller_id === params[0]).map((s) => ({ id: s.id, codigo: s.codigo, codigos_alternativos: s.codigos_alternativos ?? null, nombre: s.nombre, marca: s.marca }))];
    }
    if (/^UPDATE repuestos_stock SET/.test(sql)) {
      if (fallar) throw new Error("falla simulada");
      assert.match(sql, /WHERE taller_id = \? AND id (IN|=)/, "el UPDATE filtra por taller");
      const cols = [...sql.matchAll(/(\w+) = \?/g)].map((m) => m[1]).filter((c) => c !== "taller_id" && c !== "id");
      const valores = params.slice(0, cols.length); const [taller, ids] = params.slice(cols.length);
      for (const s of STOCK) if (s.taller_id === taller && [].concat(ids).includes(s.id)) cols.forEach((c, i) => { s[c] = valores[i]; });
      return [{ affectedRows: 1 }];
    }
    if (/^INSERT INTO repuestos_stock/.test(sql)) {
      for (const [taller_id, tipo, codigo, nombre, marca, stock_actual, stock_minimo, precio_costo, precio_venta, codigos_alternativos] of params[0]) {
        STOCK.push({ id: nextId++, taller_id, tipo, codigo, nombre, marca, stock_actual, stock_minimo, precio_costo, precio_venta, codigos_alternativos });
      }
      return [{ affectedRows: params[0].length }];
    }
    return [[]];
  },
};
const fakePool = { async getConnection() { return Object.create(conn); }, async execute() { return [[]]; }, async query(sql) { if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }]; return [[]]; } };
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "Diego", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("importar stock: crea, actualiza solo lo pedido y aísla talleres", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (body, token = tok()) => {
    const r = await fetch(base + "/api/gestion/stock/importar", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.33.0.${++n}` }, body: JSON.stringify(body) });
    let j = {}; try { j = await r.json(); } catch {}
    return { status: r.status, body: j };
  };
  const NUEVO = { codigo: "NEW1", nombre: "Artículo nuevo", marca: "BOSCH", stock_actual: 3, precio_venta: 500, precio_costo: 250, tipo: "LUBRICANTE" };
  try {
    assert.equal((await call({ items: [NUEVO] }, tok({ rol: "MECANICO" }))).status, 403);
    // validaciones: nada se guarda
    for (const malo of [
      { items: [] },
      { items: [{ ...NUEVO, codigo: "" }] },
      { items: [{ ...NUEVO, nombre: " " }] },
      { items: [{ ...NUEVO, precio_venta: -5 }] },
      { items: [{ ...NUEVO, stock_actual: "mucho" }] },
      { items: [{ ...NUEVO, tipo: "COSA" }] },
      { items: Array.from({ length: 201 }, (_, i) => ({ ...NUEVO, codigo: `C${i}` })) },
    ]) assert.equal((await call(malo)).status, 400, JSON.stringify(malo).slice(0, 60));
    assert.equal(STOCK.length, 2, "lo inválido no guarda nada");

    // existente SIN pedir actualizar: no se toca; nuevo: se crea con todo
    let r = await call({ items: [{ codigo: "abc1", nombre: "Filtro NUEVO nombre", precio_venta: 999, stock_actual: 50 }, NUEVO] });
    assert.equal(r.status, 200); assert.deepEqual(r.body.data, { creados: 1, actualizados: 0, sin_cambios: 1, omitidos: [] });
    assert.equal(STOCK[0].precio_venta, 200); assert.equal(STOCK[0].stock_actual, 5);
    const nuevo = STOCK.find((s) => s.codigo === "NEW1");
    assert.equal(nuevo.taller_id, 4); assert.equal(nuevo.tipo, "LUBRICANTE"); assert.equal(nuevo.stock_actual, 3);

    // actualizar SOLO precio de venta: el stock no se pisa; el código no distingue mayúsculas; no toca otro taller
    r = await call({ items: [{ codigo: "abc1", nombre: "Filtro NUEVO nombre", precio_venta: 999, stock_actual: 50 }], actualizar: { precio_venta: true } });
    assert.deepEqual(r.body.data, { creados: 0, actualizados: 1, sin_cambios: 0, omitidos: [] });
    assert.equal(STOCK[0].precio_venta, 999); assert.equal(STOCK[0].stock_actual, 5, "el stock NO se pisa si no se pidió");
    assert.equal(STOCK[0].nombre, "Filtro viejo"); assert.equal(STOCK[1].precio_venta, 2, "no toca el stock de otro taller");

    // pidiendo el stock sí se actualiza; si la fila no trae ese dato, no se pisa
    r = await call({ items: [{ codigo: "ABC1", nombre: "x", stock_actual: 50 }, { codigo: "NEW1", nombre: "x" }], actualizar: { stock_actual: true } });
    assert.equal(STOCK[0].stock_actual, 50); assert.equal(nuevo.stock_actual, 3, "sin dato en el archivo no se pisa");

    // stock negativo (venía así del sistema anterior): no frena el lote, se carga en 0
    r = await call({ items: [{ codigo: "NEG1", nombre: "Con stock negativo", stock_actual: -3 }, { codigo: "OK1", nombre: "Normal", stock_actual: 2 }] });
    assert.equal(r.status, 200); assert.equal(r.body.data.creados, 2);
    assert.equal(STOCK.find((x) => x.codigo === "NEG1").stock_actual, 0);

    // un código repetido en el lote queda una sola vez (el último)
    r = await call({ items: [{ codigo: "DUP", nombre: "primero" }, { codigo: "dup", nombre: "segundo", precio_venta: 1 }] });
    assert.deepEqual(r.body.data, { creados: 1, actualizados: 0, sin_cambios: 0, omitidos: [] });
    assert.equal(STOCK.find((s) => s.codigo === "dup").nombre, "segundo");

    // códigos de barras: en un artículo nuevo se guardan; en uno existente se SUMAN a los que ya tenía
    r = await call({ items: [{ codigo: "BAR1", nombre: "Con barras", codigos_alternativos: "7791111, 7792222, bar1" }] });
    assert.equal(STOCK.find((s) => s.codigo === "BAR1").codigos_alternativos, "7791111, 7792222", "no repite el código principal");
    r = await call({ items: [{ codigo: "bar1", nombre: "x", codigos_alternativos: "7792222; 7793333" }] });
    assert.deepEqual(r.body.data, { creados: 0, actualizados: 1, sin_cambios: 0, omitidos: [] });
    assert.equal(STOCK.find((s) => s.codigo === "BAR1").codigos_alternativos, "7791111, 7792222, 7793333");
    r = await call({ items: [{ codigo: "BAR1", nombre: "x", codigos_alternativos: "7791111" }] });
    assert.deepEqual(r.body.data, { creados: 0, actualizados: 0, sin_cambios: 1, omitidos: [] }, "lo que ya tenía no cuenta como cambio");
    assert.equal(STOCK.find((s) => s.taller_id === 9).codigos_alternativos ?? null, null, "no toca otro taller");

    // un código que ya es de OTRO artículo no se pisa (ni principal ni de barras), y se avisa
    r = await call({ items: [{ codigo: "NUEVO9", nombre: "Otro", codigos_alternativos: "7791111, 5550001" }] });
    assert.equal(r.body.data.creados, 1);
    assert.equal(STOCK.find((s) => s.codigo === "NUEVO9").codigos_alternativos, "5550001", "se queda sin el código que ya era de BAR1");
    assert.equal(r.body.data.omitidos.length, 1);
    assert.match(r.body.data.omitidos[0].motivo, /7791111.*Con barras/);
    r = await call({ items: [{ codigo: "7-791111", nombre: "Choca con barras de BAR1" }] });
    assert.equal(r.body.data.creados, 0, "mismo código aunque cambie un guion");
    assert.equal(r.body.data.omitidos.length, 1);
    r = await call({ items: [{ codigo: "BAR1", nombre: "x", codigos_alternativos: "5550001" }] });
    assert.equal(r.body.data.omitidos.length, 1, "alternativo que es de NUEVO9 no se suma a BAR1");
    assert.ok(!STOCK.find((s) => s.codigo === "BAR1").codigos_alternativos.includes("5550001"));

    // si algo falla a mitad de camino, el lote no queda a medias
    const antes = JSON.stringify(STOCK);
    fallar = true;
    r = await call({ items: [{ codigo: "ZZZ", nombre: "nuevo que no debe quedar" }, { codigo: "ABC1", nombre: "x", precio_venta: 1 }], actualizar: { precio_venta: true } });
    assert.equal(r.status, 500);
    assert.equal(JSON.stringify(STOCK), antes, "se deshace todo el lote");
    assert.ok(log.includes("rollback"));
  } finally { server.close(); }
});
