// Solicitudes que llegan por WhatsApp: cada taller ve y gestiona solo las suyas.
// También: solo la consola central puede pasar un taller a producción de ARCA.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let SOL, sinTabla, ambienteGuardado, ultimoSqlListado = "";
const reset = () => {
  SOL = [
    { id: 1, taller_id: 4, telefono: "5493435000001", patente: "AB123CD", tipo: "TURNO", detalle: "Cambio de aceite", franja_horaria: "mañana", estado: "PENDIENTE", created_at: new Date(), marca: "Ford", modelo: "Ka", cliente_nombre: "Juan" },
    { id: 2, taller_id: 4, telefono: "5493435000002", patente: null, tipo: "PRESUPUESTO", detalle: "Frenos", franja_horaria: null, estado: "ATENDIDA", created_at: new Date() },
    { id: 3, taller_id: 9, telefono: "5493435999999", patente: "ZZ999ZZ", tipo: "TURNO", detalle: "AJENA", estado: "PENDIENTE", created_at: new Date() },
  ];
  sinTabla = false; ambienteGuardado = undefined;
};
reset();
const fakePool = {
  async execute(sql) { if (/FROM talleres/.test(sql)) return [[{ id: 4, nombre: "Fischer", slug: "fischer" }]]; return [[]]; },
  async query(sql, p = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/solicitudes_whatsapp/.test(sql) && sinTabla) throw Object.assign(new Error("no table"), { code: "ER_NO_SUCH_TABLE" });
    if (/COUNT\(\*\) AS n FROM solicitudes_whatsapp/.test(sql)) return [[{ n: SOL.filter((s) => s.taller_id === p[0] && s.estado === "PENDIENTE").length }]];
    if (/FROM solicitudes_whatsapp s/.test(sql)) ultimoSqlListado = sql;
    if (/FROM solicitudes_whatsapp s/.test(sql)) return [SOL.filter((s) => s.taller_id === p[0] && (!p[1] || s.estado === p[1]))];
    if (/UPDATE solicitudes_whatsapp SET estado/.test(sql)) { const s = SOL.find((x) => x.id === p[1] && x.taller_id === p[2]); if (s) s.estado = p[0]; return [{ affectedRows: s ? 1 : 0 }]; }
    if (/UPDATE talleres/.test(sql)) { ambienteGuardado = p[10]; return [{ affectedRows: 1 }]; }
    if (/FROM talleres/.test(sql)) return [[{ id: 4, nombre: "Fischer" }]];
    return [[]];
  },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "G", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("solicitudes de WhatsApp y ambiente de ARCA", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (method, url, { token = tok(), body } = {}) => {
    const r = await fetch(base + url, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "X-Forwarded-For": `172.60.0.${++n}` }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    return { status: r.status, body: j };
  };
  try {
    assert.equal((await fetch(base + "/api/gestion/solicitudes-whatsapp")).status, 401);
    // cada taller ve solo las suyas (el mecánico también las ve: es atención al cliente)
    let r = await call("GET", "/api/gestion/solicitudes-whatsapp", { token: tok({ rol: "MECANICO" }) });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data.map((x) => x.id), [1, 2]);
    assert.ok(!JSON.stringify(r.body).includes("AJENA"));
    r = await call("GET", "/api/gestion/solicitudes-whatsapp?estado=pendiente");
    assert.deepEqual(r.body.data.map((x) => x.id), [1]);
    // la tabla la crea el chatbot con otra colación: la patente se compara con colación explícita (si no, MySQL da error 1267)
    assert.match(ultimoSqlListado, /s\.patente COLLATE utf8mb4_unicode_ci/);
    assert.equal((await call("GET", "/api/gestion/solicitudes-whatsapp/pendientes")).body.data.pendientes, 1);
    // cambiar estado: solo las propias, con estado válido
    assert.equal((await call("PATCH", "/api/gestion/solicitudes-whatsapp/3", { body: { estado: "ATENDIDA" } })).status, 404);
    assert.equal(SOL.find((s) => s.id === 3).estado, "PENDIENTE");
    assert.equal((await call("PATCH", "/api/gestion/solicitudes-whatsapp/1", { body: { estado: "BORRAR" } })).status, 400);
    assert.equal((await call("PATCH", "/api/gestion/solicitudes-whatsapp/abc", { body: { estado: "ATENDIDA" } })).status, 400);
    assert.equal((await call("PATCH", "/api/gestion/solicitudes-whatsapp/1", { body: { estado: "ATENDIDA" } })).status, 200);
    assert.equal(SOL.find((s) => s.id === 1).estado, "ATENDIDA");
    // antes de que el chatbot cree la tabla: pantalla vacía, no error
    sinTabla = true;
    r = await call("GET", "/api/gestion/solicitudes-whatsapp");
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data, []);
    assert.equal((await call("GET", "/api/gestion/solicitudes-whatsapp/pendientes")).body.data.pendientes, 0);

    // ambiente de ARCA: el administrador del taller NO lo puede cambiar; la consola central sí
    await call("PUT", "/api/gestion/mi-taller", { body: { nombre: "Fischer", arca_ambiente: "PROD" } });
    assert.equal(ambienteGuardado, null, "un admin de taller no puede pasar a producción");
    await call("PUT", "/api/gestion/mi-taller", { token: tok({ rol: "SUPERADMIN" }), body: { nombre: "Fischer", arca_ambiente: "PROD" } });
    assert.equal(ambienteGuardado, "PROD");
  } finally { server.close(); }
});
