// Lista de precios de proveedores: sugerencias de vínculo, vínculos y costos desde la lista.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));
const { mejorCoincidencia } = require(path.join(BACKEND, "src/utils/match-lista"));

const LISTA = [
  { id: 1, taller_id: 4, marca: "IPONE", codigo: "81078", descripcion: "IPONE 10.3-4T 10W30 X 1 lts 81078", precio: 19933.05 },
  { id: 2, taller_id: 4, marca: "IPONE", codigo: "80641", descripcion: "IPONE X-TREM CHAIN ROAD X 250 ml 80641", precio: 24312.28 },
  { id: 3, taller_id: 4, marca: "IPONE", codigo: "80858", descripcion: "IPONE X-TREM CHAIN ROAD X 500 ml 80858", precio: 35449.12 },
  { id: 4, taller_id: 4, marca: "IPONE", codigo: "80073", descripcion: "IPONE M4 SCOOT-4T 20W50 X 1 lts 80073", precio: 19819.16 },
  { id: 5, taller_id: 4, marca: "IPONE", codigo: "81095", descripcion: "IPONE M4 20W50 MINERAL 81095", precio: 14265.22 },
  { id: 6, taller_id: 4, marca: "AMA", codigo: "23-003-40", descripcion: "AMA GL 75W 80 SEMISINTETICO BOTELLA 1 L 23-003-40", precio: 13068.7 },
  { id: 7, taller_id: 4, marca: "IPONE", codigo: "80061 / 81087", descripcion: "IPONE 15.5-4T 15W50 X 1 lts 80061 81087", precio: 19933.05 },
  { id: 8, taller_id: 9, marca: "IPONE", codigo: "1", descripcion: "IPONE OTRO TALLER 10W30", precio: 1 },
];
const STOCK = [
  { id: 10, taller_id: 4, codigo: "3700142400467", nombre: "IPONE 10.3 4T 10W30 X 1L", marca: "IPONE", tipo: "LUBRICANTE", precio_venta: 16500, precio_costo: 0 },
  { id: 11, taller_id: 4, codigo: "3700142401563", nombre: "IPONE LUBRICANTE X-TREM CHAIN ROAD X 250ML", marca: "IPONE", tipo: "LUBRICANTE", precio_venta: 18500, precio_costo: 0 },
  { id: 12, taller_id: 4, codigo: "3700142408074", nombre: "IPONE LUBRICANTE X-TREM CHAIN ROAD X 500ML", marca: "IPONE", tipo: "LUBRICANTE", precio_venta: 49000, precio_costo: 0 },
  { id: 13, taller_id: 4, codigo: "3700142001602", nombre: "IPONE M4 4T 20W50 X 1L", marca: "IPONE", tipo: "LUBRICANTE", precio_venta: 12000, precio_costo: 0 },
  { id: 14, taller_id: 4, codigo: "7791797832570", nombre: "AMA GL 75W80 SEMISINTETICO 1L", marca: "AMA", tipo: "LUBRICANTE", precio_venta: 21000, precio_costo: 0 },
  { id: 15, taller_id: 4, codigo: "X1", nombre: "BOSCH BUJIA", marca: "BOSCH", tipo: "REPUESTO", precio_venta: 100, precio_costo: 0 },
  { id: 16, taller_id: 4, codigo: "MO1", nombre: "Cambio de aceite", marca: null, tipo: "MANO_DE_OBRA", precio_venta: 20000, precio_costo: 0 },
  { id: 17, taller_id: 4, codigo: "3700142332324", nombre: "IPONE 15.5 4T 15W50 X 1L", marca: "IPONE", tipo: "LUBRICANTE", precio_venta: 14000, precio_costo: 0 },
];
let vinculos = []; // { stock_item_id, lista_item_id, taller_id }
let tablas = true;
const err = (code) => Object.assign(new Error(code), { code });
const fakePool = {
  async getConnection() { throw new Error("no se usa"); },
  async execute() { return [[]]; },
  async query(sql, params = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    const esLista = /lista_precios_proveedor|stock_lista_vinculo/.test(sql);
    if (esLista && !tablas) throw err("ER_NO_SUCH_TABLE");
    if (/(SELECT|UPDATE|DELETE)/.test(sql) && /repuestos_stock|lista_precios_proveedor|stock_lista_vinculo/.test(sql) && !/taller_id = \?/.test(sql) && !/INSERT/.test(sql)) {
      throw new Error("consulta sin filtro de taller: " + sql);
    }
    if (/FROM lista_precios_proveedor l\s+LEFT JOIN/.test(sql)) {
      return [LISTA.filter((l) => l.taller_id === params[0]).map((l) => ({ ...l, stock_item_id: (vinculos.find((v) => v.lista_item_id === l.id) || {}).stock_item_id ?? null, precio_anterior: null, rubro: null, presentacion: null, fecha_lista: null }))];
    }
    if (/FROM repuestos_stock s\s+LEFT JOIN stock_lista_vinculo/.test(sql)) {
      return [STOCK.filter((s) => s.taller_id === params[0] && s.tipo !== "MANO_DE_OBRA" && s.marca && !vinculos.some((v) => v.stock_item_id === s.id))];
    }
    if (/SELECT id FROM repuestos_stock/.test(sql)) return [STOCK.filter((s) => s.taller_id === params[0] && params[1].includes(s.id)).map((s) => ({ id: s.id }))];
    if (/SELECT id FROM lista_precios_proveedor/.test(sql)) return [LISTA.filter((l) => l.taller_id === params[0] && params[1].includes(l.id)).map((l) => ({ id: l.id }))];
    if (/SELECT lista_item_id, stock_item_id FROM stock_lista_vinculo/.test(sql)) return [vinculos.filter((v) => v.taller_id === params[0] && params[1].includes(v.lista_item_id))];
    if (/INSERT INTO stock_lista_vinculo/.test(sql)) {
      const [s, l, t] = params;
      vinculos = vinculos.filter((v) => v.stock_item_id !== s);
      vinculos.push({ stock_item_id: s, lista_item_id: l, taller_id: t });
      return [{ affectedRows: 1 }];
    }
    if (/DELETE FROM stock_lista_vinculo/.test(sql)) {
      const antes = vinculos.length;
      vinculos = vinculos.filter((v) => !(v.stock_item_id === params[0] && v.taller_id === params[1]));
      return [{ affectedRows: antes - vinculos.length }];
    }
    if (/UPDATE repuestos_stock s/.test(sql)) {
      const [factor, taller, ids] = params;
      let n = 0;
      for (const v of vinculos) {
        if (v.taller_id !== taller) continue;
        if (ids && !ids.includes(v.stock_item_id)) continue;
        const s = STOCK.find((x) => x.id === v.stock_item_id && x.taller_id === taller);
        const l = LISTA.find((x) => x.id === v.lista_item_id && x.taller_id === taller);
        if (s && l) { s.precio_costo = Math.round(l.precio * factor * 100) / 100; n += 1; }
      }
      return [{ affectedRows: n }];
    }
    return [[]];
  },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "Diego", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("matching: solo propone coincidencias claras", () => {
  const L = LISTA.filter((l) => l.taller_id === 4);
  const pide = (nombre, marca = "IPONE") => mejorCoincidencia({ nombre, marca, codigo: "123" }, L)?.lista.id ?? null;
  assert.equal(pide("IPONE 10.3 4T 10W30 X 1L"), 1);
  assert.equal(pide("IPONE LUBRICANTE X-TREM CHAIN ROAD X 250ML"), 2);
  assert.equal(pide("IPONE LUBRICANTE X-TREM CHAIN ROAD X 500ML"), 3, "500 ml no se confunde con 250 ml");
  assert.equal(pide("IPONE LUBRICANTE X-TREM CHAIN ROAD X 750ML"), null, "presentación distinta: no hay coincidencia");
  assert.equal(pide("IPONE M4 4T 20W50 X 1L"), null, "M4 común no se confunde con M4 SCOOT");
  assert.equal(pide("AMA GL 75W80 SEMISINTETICO 1L", "AMA"), 6);
  assert.equal(pide("IPONE 15.5 4T 15W50 X 1L"), 7, "códigos con barra en la lista no estorban");
  assert.equal(pide("IPONE 10.3 4T 10W30 X 1L", "MOTUL"), null, "otra marca: no hay coincidencia");
  assert.equal(mejorCoincidencia({ nombre: "IPONE X", marca: null, codigo: "" }, L), null, "sin marca no se sugiere");
});

test("lista de precios: sugerencias, vínculos y costos", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (method, url, body, token = tok()) => {
    const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.31.0.${++n}` }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 40));
    return { status: r.status, body: j };
  };
  try {
    assert.equal((await call("GET", "/api/gestion/lista-precios", null, tok({ rol: "MECANICO" }))).status, 403);
    let r = await call("GET", "/api/gestion/lista-precios");
    assert.equal(r.status, 200); assert.equal(r.body.data.length, 7, "solo la lista de su taller");
    assert.ok(!r.body.data.some((l) => l.taller_id === 9 || /OTRO TALLER/.test(l.descripcion)));

    r = await call("GET", "/api/gestion/lista-precios/sugerencias");
    const pares = r.body.data.map((d) => [d.stock.id, d.lista.id]).sort((a, b) => a[0] - b[0]);
    assert.deepEqual(pares, [[10, 1], [11, 2], [12, 3], [14, 6], [17, 7]], JSON.stringify(pares));

    // vincular lo sugerido
    r = await call("POST", "/api/gestion/lista-precios/vincular", { pares: pares.map(([s, l]) => ({ stock_item_id: s, lista_item_id: l })) });
    assert.equal(r.status, 201); assert.equal(vinculos.length, 5);
    r = await call("GET", "/api/gestion/lista-precios/sugerencias");
    assert.equal(r.body.data.length, 0, "ya no vuelve a sugerir lo vinculado");

    // validaciones
    assert.equal((await call("POST", "/api/gestion/lista-precios/vincular", { pares: [] })).status, 400);
    assert.equal((await call("POST", "/api/gestion/lista-precios/vincular", { pares: [{ stock_item_id: 13, lista_item_id: 8 }] })).status, 404, "línea de otro taller");
    assert.equal((await call("POST", "/api/gestion/lista-precios/vincular", { pares: [{ stock_item_id: 13, lista_item_id: 1 }] })).status, 409, "línea ya usada por otro artículo");
    assert.equal((await call("POST", "/api/gestion/lista-precios/vincular", { pares: [{ stock_item_id: 13, lista_item_id: 4 }, { stock_item_id: 15, lista_item_id: 4 }] })).status, 400, "dos artículos a la misma línea");
    assert.equal((await call("POST", "/api/gestion/lista-precios/vincular", { pares: [{ stock_item_id: 13, lista_item_id: 4 }] }, tok({ tallerId: 9 }))).status, 404, "otro taller no vincula lo ajeno");

    // costos: hay que decir si lleva IVA
    assert.equal((await call("POST", "/api/gestion/lista-precios/aplicar-costos", {})).status, 400);
    assert.equal((await call("POST", "/api/gestion/lista-precios/aplicar-costos", { iva: "TAL VEZ" })).status, 400);
    assert.equal(STOCK[0].precio_costo, 0, "sin elegir IVA no se toca nada");
    r = await call("POST", "/api/gestion/lista-precios/aplicar-costos", { iva: "NO_INCLUIDO" });
    assert.equal(r.status, 200); assert.equal(r.body.data.actualizados, 5);
    assert.equal(STOCK[0].precio_costo, Math.round(19933.05 * 1.21 * 100) / 100, "sin IVA en la lista: se suma 21%");
    assert.equal(STOCK[3].precio_costo, 0, "lo no vinculado no cambia");
    STOCK.forEach((s) => (s.precio_costo = 0));
    r = await call("POST", "/api/gestion/lista-precios/aplicar-costos", { iva: "INCLUIDO", stock_item_ids: [10] });
    assert.equal(r.body.data.actualizados, 1); assert.equal(STOCK[0].precio_costo, 19933.05); assert.equal(STOCK[1].precio_costo, 0, "solo el seleccionado");
    assert.equal((await call("POST", "/api/gestion/lista-precios/aplicar-costos", { iva: "INCLUIDO", stock_item_ids: [] })).status, 400);
    assert.equal((await call("POST", "/api/gestion/lista-precios/aplicar-costos", { iva: "INCLUIDO" }, tok({ tallerId: 9 }))).body.data.actualizados, 0, "otro taller no toca los costos ajenos");

    // desvincular
    assert.equal((await call("DELETE", "/api/gestion/lista-precios/vinculo/10", null, tok({ tallerId: 9 }))).status, 200);
    assert.equal(vinculos.length, 5, "otro taller no desvincula lo ajeno");
    assert.equal((await call("DELETE", "/api/gestion/lista-precios/vinculo/10")).status, 200);
    assert.equal(vinculos.length, 4);

    // sin tablas: se avisa, no se pierde nada
    tablas = false;
    assert.equal((await call("GET", "/api/gestion/lista-precios")).status, 200);
    r = await call("POST", "/api/gestion/lista-precios/vincular", { pares: [{ stock_item_id: 10, lista_item_id: 1 }] });
    assert.equal(r.status, 503); assert.match(r.body.message, /crear-lista-precios-proveedor\.sql/);
  } finally { server.close(); }
});
