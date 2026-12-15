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
const PROVEEDORES = [{ id: 1, taller_id: 4, nombre: "Auto Náutica SA" }, { id: 2, taller_id: 9, nombre: "Ajeno SRL" }];
let columnas = true;
let ultimoUpdate = "";
// Aplica los filtros que arma el controlador (taller, proveedor, marca, texto, solo vinculadas).
function filtrar(sql, params) {
  const [taller, ...resto] = params;
  let i = 0;
  let out = LISTA.filter((l) => l.taller_id === taller).map((l) => ({ ...l, stock_item_id: (vinculos.find((v) => v.lista_item_id === l.id) || {}).stock_item_id ?? null, precio_anterior: l.precio_anterior ?? null, rubro: l.rubro ?? null, presentacion: null, fecha_lista: null, proveedor: l.proveedor ?? null, iva_incluido: l.iva_incluido == null ? null : l.iva_incluido ? 1 : 0 }));
  if (/l\.proveedor IS NULL/.test(sql)) out = out.filter((l) => l.proveedor === null);
  else if (/l\.proveedor = \?/.test(sql)) { const v = resto[i++]; out = out.filter((l) => l.proveedor === v); }
  if (/l\.marca = \?/.test(sql)) { const v = resto[i++]; out = out.filter((l) => l.marca === v); }
  if (/l\.descripcion LIKE/.test(sql)) { const v = String(resto[i++]).replace(/[%\\]/g, "").toLowerCase(); i += 2; out = out.filter((l) => `${l.descripcion} ${l.codigo} ${l.rubro || ""}`.toLowerCase().includes(v)); }
  if (/v\.stock_item_id IS NOT NULL/.test(sql)) out = out.filter((l) => l.stock_item_id !== null);
  return out;
}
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
    if (/INSERT INTO lista_precios_proveedor/.test(sql)) {
      if (!columnas) throw err("ER_BAD_FIELD_ERROR");
      for (const [taller, proveedorId, proveedor, marca, codigo, descripcion, rubro, precio, iva, fecha] of params[0]) {
        const ya = LISTA.find((l) => l.taller_id === taller && l.proveedor === proveedor && l.marca === marca && l.codigo === codigo);
        if (ya) { if (ya.precio !== precio) ya.precio_anterior = ya.precio; Object.assign(ya, { proveedor_id: proveedorId, precio, marca, descripcion, rubro, iva_incluido: iva === 1 }); }
        else LISTA.push({ id: 100 + LISTA.length, taller_id: taller, proveedor_id: proveedorId, proveedor, marca, codigo, descripcion, rubro, precio, precio_anterior: null, iva_incluido: iva === 1, fecha_lista: fecha });
      }
      return [{ affectedRows: params[0].length }];
    }
    if (/SELECT id, nombre FROM proveedores WHERE taller_id = \?$/.test(sql)) return [PROVEEDORES.filter((p) => p.taller_id === params[0])];
    if (/INSERT INTO proveedores/.test(sql)) { PROVEEDORES.push({ id: 50 + PROVEEDORES.length, taller_id: params[0], nombre: params[1] }); return [{ insertId: 49 + PROVEEDORES.length }]; }
    if (/SELECT id, nombre FROM proveedores/.test(sql)) return [[PROVEEDORES.find((p) => p.id === params[0] && p.taller_id === params[1])].filter(Boolean)];
    if (/SELECT COUNT\(\*\) AS total FROM lista_precios_proveedor l/.test(sql)) return [[{ total: filtrar(sql, params).length }]];
    if (/SELECT COUNT\(\*\) AS n FROM repuestos_stock s/.test(sql)) {
      const ids = /s\.id IN/.test(sql) ? params[1] : null;
      const n = vinculos.filter((v) => v.taller_id === params[0] && (!ids || ids.includes(v.stock_item_id)) && LISTA.find((l) => l.id === v.lista_item_id)?.iva_incluido == null).length;
      return [[{ n }]];
    }
    if (/FROM lista_precios_proveedor l\s+LEFT JOIN/.test(sql)) {
      if (!columnas) throw err("ER_BAD_FIELD_ERROR");
      return [filtrar(sql, params).slice(0, /LIMIT \?/.test(sql) ? params[params.length - 1] : 99999)];
    }
    if (/GROUP BY proveedor, iva_incluido, marca/.test(sql)) {
      const g = new Map();
      for (const l of LISTA.filter((x) => x.taller_id === params[0])) { const k = [l.proveedor ?? null, l.iva_incluido ?? null, l.marca].join("|"); g.set(k, { proveedor: l.proveedor ?? null, iva_incluido: l.iva_incluido == null ? null : l.iva_incluido ? 1 : 0, marca: l.marca, lineas: (g.get(k)?.lineas || 0) + 1 }); }
      return [[...g.values()]];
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
      ultimoUpdate = sql;
      const [factorSinDefinir, taller, ids] = params;
      let n = 0;
      for (const v of vinculos) {
        if (v.taller_id !== taller) continue;
        if (ids && !ids.includes(v.stock_item_id)) continue;
        const s = STOCK.find((x) => x.id === v.stock_item_id && x.taller_id === taller);
        const l = LISTA.find((x) => x.id === v.lista_item_id && x.taller_id === taller);
        const factor = l && l.iva_incluido == null ? factorSinDefinir : l && l.iva_incluido ? 1 : 1.21;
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

    r = await call("GET", "/api/gestion/lista-precios/sugerencias?proveedor=Nadie");
    assert.equal(r.body.data.length, 0, "filtrando por un proveedor sin líneas no sugiere nada");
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

test("lista de precios: importar por proveedor, IVA propio y búsqueda", async () => {
  tablas = true;
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 100;
  const call = async (method, url, body, token = tok()) => {
    const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.32.0.${++n}` }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 40));
    return { status: r.status, body: j };
  };
  const U = "/api/gestion/lista-precios";
  const ok = { proveedor: "Auto Náutica", iva_incluido: false, lineas: [
    { codigo: "WL10121", marca: "WIX", rubro: "FILTROS DE ACEITE", descripcion: "FILTROS DE ACEITE S10", precio: 11282.4 },
    { codigo: "EC48810HP", marca: "ANS", rubro: "PASTILLAS", descripcion: "PASTILLAS COROLLA", precio: 33238 },
  ] };
  try {
    assert.equal((await call("POST", `${U}/importar`, ok, tok({ rol: "MECANICO" }))).status, 403);
    // validaciones: nada se guarda a medias
    const antes = LISTA.length;
    assert.equal((await call("POST", `${U}/importar`, { ...ok, proveedor: "" })).status, 400, "sin proveedor");
    assert.equal((await call("POST", `${U}/importar`, { ...ok, iva_incluido: undefined })).status, 400, "hay que decir si lleva IVA");
    assert.equal((await call("POST", `${U}/importar`, { ...ok, iva_incluido: "no" })).status, 400, "IVA tiene que ser sí o no");
    assert.equal((await call("POST", `${U}/importar`, { ...ok, lineas: [] })).status, 400);
    assert.equal((await call("POST", `${U}/importar`, { ...ok, lineas: [{ ...ok.lineas[0], precio: -1 }] })).status, 400, "precio negativo");
    assert.equal((await call("POST", `${U}/importar`, { ...ok, lineas: [{ ...ok.lineas[0], codigo: "" }] })).status, 400, "sin código");
    assert.equal((await call("POST", `${U}/importar`, { ...ok, lineas: Array.from({ length: 501 }, () => ok.lineas[0]) })).status, 400, "lote demasiado grande");
    assert.equal(LISTA.length, antes, "las pruebas inválidas no guardan nada");
    assert.equal(PROVEEDORES.filter((p) => p.taller_id === 4).length, 1, "lo inválido tampoco crea proveedores");

    let r = await call("POST", `${U}/importar`, ok);
    assert.equal(r.status, 200); assert.equal(r.body.data.procesadas, 2);
    assert.equal(LISTA.length, antes + 2);
    const wix = LISTA.find((l) => l.codigo === "WL10121" && l.taller_id === 4);
    assert.equal(wix.proveedor, "Auto Náutica"); assert.equal(wix.iva_incluido, false); assert.equal(wix.precio, 11282.4);

    // con un nombre escrito a mano, el proveedor se crea en Compras y la lista queda unida a él
    const provAntes = PROVEEDORES.filter((p) => p.taller_id === 4).length;
    assert.equal(provAntes, 2, "'Auto Náutica' se creó en Compras al importar");
    assert.equal(wix.proveedor_id, PROVEEDORES.find((p) => p.taller_id === 4 && p.nombre === "Auto Náutica").id);
    // proveedor de la agenda de Compras: la lista queda vinculada a él, aunque se escriba otro nombre
    r = await call("POST", `${U}/importar`, { ...ok, proveedor: "lo que sea", proveedor_id: 1, lineas: [{ ...ok.lineas[1], codigo: "EC1" }] });
    assert.equal(r.status, 200);
    const vinc = LISTA.find((l) => l.codigo === "EC1");
    assert.equal(vinc.proveedor_id, 1); assert.equal(vinc.proveedor, "Auto Náutica SA", "usa el nombre del proveedor de Compras");
    assert.equal((await call("POST", `${U}/importar`, { ...ok, proveedor_id: 2 })).status, 404, "proveedor de otro taller");
    assert.equal((await call("POST", `${U}/importar`, { ...ok, proveedor_id: "x" })).status, 400);
    LISTA.splice(LISTA.indexOf(vinc), 1);

    // volver a cargar la misma lista con un precio nuevo: actualiza, no duplica, y guarda el anterior
    r = await call("POST", `${U}/importar`, { ...ok, lineas: [{ ...ok.lineas[0], precio: 12000 }] });
    assert.equal(LISTA.length, antes + 2, "no duplica");
    assert.equal(wix.precio, 12000); assert.equal(wix.precio_anterior, 11282.4);
    // el mismo código de otro proveedor es otra línea
    await call("POST", `${U}/importar`, { ...ok, proveedor: "Otro Mayorista", iva_incluido: true, lineas: [ok.lineas[0]] });
    assert.equal(LISTA.filter((l) => l.codigo === "WL10121" && l.taller_id === 4).length, 2);

    // búsqueda en el servidor + resumen
    r = await call("GET", `${U}?q=pastillas&proveedor=${encodeURIComponent("Auto Náutica")}`);
    assert.equal(r.body.data.length, 1); assert.equal(r.body.total, 1); assert.equal(r.body.data[0].iva_incluido, false);
    r = await call("GET", `${U}?proveedor=__SIN__`);
    assert.ok(r.body.data.length > 0 && r.body.data.every((l) => l.proveedor === null), "las líneas viejas quedan como 'sin proveedor'");
    r = await call("GET", `${U}/resumen`);
    assert.ok(r.body.data.some((g) => g.proveedor === "Auto Náutica" && g.iva_incluido === false && g.marca === "WIX"));
    assert.ok(!JSON.stringify((await call("GET", `${U}`, null, tok({ tallerId: 9 }))).body).includes("Auto Náutica"), "otro taller no ve la lista");
    assert.equal((await call("POST", `${U}/importar/fin`, { proveedor: "Auto Náutica", total: 2 })).status, 200);

    // reconoce el repuesto por su código aunque la descripción no se parezca
    const s = { id: 99, nombre: "WIX FILTRO ACEITE CHEVROLET S10/TRAIL BLAZER WL10121", marca: "WIX", codigo: "7790184003517" };
    assert.equal(mejorCoincidencia(s, LISTA.filter((l) => l.taller_id === 4 && l.proveedor === "Auto Náutica"))?.lista.codigo, "WL10121");
    assert.equal(mejorCoincidencia(s, LISTA.filter((l) => l.taller_id === 4 && l.proveedor === "Auto Náutica")).metodo, "codigo");
    assert.equal(mejorCoincidencia({ nombre: "IPONE 10.3 4T 10W30 X 1L", marca: "IPONE", codigo: "123" }, LISTA.filter((l) => l.taller_id === 4)).metodo, "nombre");
    assert.equal(mejorCoincidencia({ ...s, marca: "ANS" }, LISTA.filter((l) => l.taller_id === 4 && l.proveedor === "Auto Náutica")), null, "otra marca: no");

    // cada lista usa su propio IVA al calcular costos; la vieja pide que se indique
    vinculos = [{ stock_item_id: 20, lista_item_id: wix.id, taller_id: 4 }, { stock_item_id: 10, lista_item_id: 1, taller_id: 4 }];
    STOCK.push({ id: 20, taller_id: 4, codigo: "W", nombre: "WIX", marca: "WIX", tipo: "REPUESTO", precio_venta: 19000, precio_costo: 0 });
    assert.equal((await call("POST", `${U}/aplicar-costos`, {})).status, 400, "hay una línea vieja sin IVA definido");
    r = await call("POST", `${U}/aplicar-costos`, { iva: "INCLUIDO" });
    assert.equal(r.body.data.actualizados, 2);
    assert.equal(STOCK.find((x) => x.id === 20).precio_costo, Math.round(12000 * 1.21 * 100) / 100, "la lista de Auto Náutica no lleva IVA: se suma aunque se diga INCLUIDO para las viejas");
    assert.equal(STOCK.find((x) => x.id === 10).precio_costo, 19933.05, "la vieja usa lo que se indicó");
    assert.match(ultimoUpdate.replace(/\s+/g, " "), /WHEN l\.iva_incluido IS NULL THEN \? WHEN l\.iva_incluido = 1 THEN 1 ELSE 1\.21 END/, "la consulta suma 21% solo a las listas sin IVA");
    // solo con el artículo de la lista nueva no hace falta indicar nada
    r = await call("POST", `${U}/aplicar-costos`, { stock_item_ids: [20] });
    assert.equal(r.status, 200);

    // base sin actualizar: mensaje claro
    columnas = false;
    r = await call("POST", `${U}/importar`, ok);
    assert.equal(r.status, 503); assert.match(r.body.message, /agregar-proveedor-iva-lista-precios\.sql/);
    r = await call("GET", `${U}`);
    assert.equal(r.status, 503);
    columnas = true;
  } finally { server.close(); }
});
