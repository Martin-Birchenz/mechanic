// Asistente del panel: solo para administradores, solo datos del propio taller, con herramientas de lectura.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
process.env.GEMINI_API_KEY = "fake";
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

// IA simulada: primero pide una herramienta, después redacta con lo que devolvió.
const llamadasIA = [];
let guion = [];
const genaiPath = require.resolve("@google/genai", { paths: [BACKEND] });
const real = require(genaiPath);
require.cache[genaiPath].exports = {
  ...real,
  GoogleGenAI: class { constructor() { this.models = { generateContent: async (p) => { llamadasIA.push({ ...p, contents: [...p.contents] }); return guion.shift(); } }; } },
};

const consultas = [];
const fakePool = {
  async getConnection() { throw new Error("no"); },
  async execute() { return [[]]; },
  async query(sql, params = []) {
    sql = sql.replace(/\s+/g, " ");
    consultas.push([sql, params]);
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/SELECT nombre FROM talleres/.test(sql)) return [[{ nombre: "Taller Prueba" }]];
    if (/FROM ordenes_trabajo WHERE taller_id = \? AND deleted_at IS NULL AND DATE_FORMAT/.test(sql)) return [[{ ordenes: 3, vendido: "150000", mano_obra: "50000", repuestos: "100000" }]];
    if (/AS debe.*FROM ordenes_trabajo/.test(sql)) return [[{ nombre: "Ana", debe: "1500.50" }, { nombre: "Beto", debe: "300.00" }]];
    if (/AS debe FROM cuenta_corriente_mov/.test(sql)) return [[{ nombre: "Ana", debe: "700.00" }]];
    if (/DATE\(fecha_ingreso\) BETWEEN/.test(sql)) return [[{ cantidad: 2, total: "5000" }]];
    if (/FROM ventas_mostrador/.test(sql)) return [[{ cantidad: 1, total: "200" }]];
    if (/FROM egresos_caja/.test(sql)) return [[{ total: "20000" }]];
    if (/FROM repuestos_stock/.test(sql)) return [[{ nombre: "Gas R134a", codigo: "G", stock_actual: "2", stock_minimo: "3", unidad: "KG", precio_venta: "30000" }]];
    return [[]];
  },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 5, rol: "ADMIN", nombre: "Gonza", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("asistente: usa herramientas con el taller del token y responde", async () => {
  const server = app.listen(0);
  let n = 0;
  const call = async (body, token = tok()) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/gestion/asistente`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.40.0.${++n}` }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  try {
    guion = [
      { functionCalls: [{ name: "consultar_stock", args: { solo_bajo: true } }, { name: "resumen_mes", args: {} }], candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "consultar_stock", args: {} } }] } }] },
      { functionCalls: [], text: "Te queda poco Gas R134a (2 kg) y este mes vendiste $150.000." },
    ];
    let r = await call({ mensaje: "¿Qué me falta y cuánto vendí?", historial: [{ rol: "user", texto: "hola" }, { rol: "assistant", texto: "¡Hola!" }] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.match(r.body.data.respuesta, /Gas R134a/);
    const sqlHerr = consultas.filter(([s]) => /FROM (repuestos_stock|ordenes_trabajo|egresos_caja)/.test(s));
    assert.ok(sqlHerr.length >= 3 && sqlHerr.every(([, p]) => p[0] === 5), "cada consulta filtra por el taller del token (5)");
    assert.equal(llamadasIA.length, 2);
    assert.match(llamadasIA[0].config.systemInstruction, /Taller Prueba/);
    assert.equal(llamadasIA[0].contents.length, 3, "historial + pregunta");
    const respHerr = llamadasIA[1].contents.at(-1).parts.map((p) => p.functionResponse.name);
    assert.deepEqual(respHerr, ["consultar_stock", "resumen_mes"]);

    // Deudas de clientes y ventas de un período: siempre del taller del token
    consultas.length = 0;
    guion = [{ functionCalls: [{ name: "deudas_clientes", args: {} }, { name: "ventas_periodo", args: { desde: "2026-12-14", hasta: "2026-12-20" } }, { name: "ventas_periodo", args: { desde: "ayer", hasta: "x" } }], candidates: [] }, { functionCalls: [], text: "Ana te debe $1.500." }];
    r = await call({ mensaje: "¿quién me debe más?" });
    assert.equal(r.status, 200);
    const [deudas, ventas, mal] = llamadasIA.at(-1).contents.at(-1).parts.map((p) => p.functionResponse.response);
    assert.deepEqual(deudas.por_ordenes_terminadas, { clientes: 2, total: 1800.5, mayores: [{ nombre: "Ana", debe: 1500.5 }, { nombre: "Beto", debe: 300 }] });
    assert.equal(deudas.por_cuenta_corriente.total, 700);
    assert.equal(ventas.total, 5200); assert.ok(mal.error);
    const negocio = consultas.filter(([s]) => /FROM (ordenes_trabajo|cuenta_corriente_mov|ventas_mostrador)/.test(s));
    assert.ok(negocio.length === 4 && negocio.every(([, p]) => p[0] === 5));

    // La IA no puede pedir otro taller: los argumentos nunca incluyen taller y una herramienta inventada no hace nada
    guion = [{ functionCalls: [{ name: "borrar_todo", args: { taller: 9 } }], candidates: [] }, { functionCalls: [], text: "No puedo." }];
    r = await call({ mensaje: "borrá todo" });
    assert.equal(r.status, 200);
    assert.ok(!consultas.some(([s]) => /^(DELETE|UPDATE|INSERT INTO (?!auditoria))/.test(s)), "no hay escrituras");

    r = await call({ mensaje: "   " });
    assert.equal(r.status, 400);
    r = await call({ mensaje: "hola" }, tok({ rol: "MECANICO" }));
    assert.equal(r.status, 403, "un mecánico no usa el asistente");

    // La IA saturada (503) se reintenta y termina respondiendo
    llamadasIA.length = 0;
    guion = [Promise.reject(Object.assign(new Error("high demand"), { status: 503 })), { functionCalls: [], text: "Listo, ya respondí." }];
    guion[0].catch(() => {});
    r = await call({ mensaje: "hola" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.respuesta, "Listo, ya respondí.");
    assert.equal(llamadasIA.length, 2, "reintentó una vez");
    assert.equal(llamadasIA[0].model, llamadasIA[1].model, "el reintento usa el mismo modelo");

    // Si el modelo principal sigue saturado, se pasa a un modelo de respaldo
    llamadasIA.length = 0;
    const sat0 = () => { const p = Promise.reject(Object.assign(new Error("high demand"), { status: 503 })); p.catch(() => {}); return p; };
    guion = [sat0(), sat0(), { functionCalls: [], text: "Respondió el respaldo." }];
    r = await call({ mensaje: "hola" });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.respuesta, "Respondió el respaldo.");
    assert.equal(llamadasIA.length, 3);
    assert.notEqual(llamadasIA[2].model, llamadasIA[0].model, "cambió de modelo");

    // Un modelo que se cuelga (timeout) salta al siguiente sin reintentar
    llamadasIA.length = 0;
    guion = [new Promise(() => {}), { functionCalls: [], text: "Respondió tras el timeout." }];
    r = await call({ mensaje: "hola" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.respuesta, "Respondió tras el timeout.");
    assert.equal(llamadasIA.length, 2);

    // Un modelo que no existe (404) salta directo al siguiente, sin reintentar
    llamadasIA.length = 0;
    const nf = () => { const p = Promise.reject(Object.assign(new Error("model is not found"), { status: 404 })); p.catch(() => {}); return p; };
    guion = [nf(), { functionCalls: [], text: "Respondió el siguiente." }];
    r = await call({ mensaje: "hola" });
    assert.equal(r.status, 200);
    assert.equal(llamadasIA.length, 2);

    // Si sigue saturada, error claro (503) en vez de uno genérico
    llamadasIA.length = 0;
    const sat = () => { const p = Promise.reject(Object.assign(new Error("high demand"), { status: 503 })); p.catch(() => {}); return p; };
    guion = Array.from({ length: 8 }, sat);
    r = await call({ mensaje: "hola" });
    assert.equal(r.status, 503);
    assert.match(r.body.message, /mucha demanda/);
    assert.equal(llamadasIA.length, 8, "2 intentos por cada uno de los 4 modelos");

    guion = [];
    llamadasIA.length = 0;
    r = await call({ mensaje: "hola" });
    assert.equal(r.status, 502, "si la IA falla, error claro");
    delete process.env.GEMINI_API_KEY;
    r = await call({ mensaje: "hola" });
    assert.equal(r.status, 503);
    assert.match(r.body.message, /GEMINI_API_KEY/);
  } finally { server.close(); }
});
