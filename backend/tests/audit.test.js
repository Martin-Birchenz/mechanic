// Prueba de integración del registro de auditoría (base simulada, HTTP real).
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

const eventos = [];          // filas insertadas en auditoria
const consultas = [];        // SELECT sobre auditoria (sql, params)
let fallarInsert = false;

const fakePool = {
  async query(sql, params = []) {
    if (/INSERT INTO auditoria/.test(sql)) {
      if (fallarInsert) throw new Error("tabla auditoria no existe");
      const [taller_id, usuario_id, usuario_nombre, rol, accion, entidad, entidad_id, detalle, ip] = params;
      eventos.push({ id: eventos.length + 1, taller_id, usuario_id, usuario_nombre, rol, accion, entidad, entidad_id, detalle, ip, created_at: "2026-12-08 22:00:00" });
      return [{ insertId: eventos.length }];
    }
    if (/FROM auditoria a/.test(sql)) {
      consultas.push({ sql, params });
      const rows = (/a\.taller_id = \?/.test(sql) ? eventos.filter((e) => e.taller_id === params[0]) : [...eventos]).reverse();
      return [rows];
    }
    return [[]];
  },
  async execute() { return [[]]; },
  async getConnection() { return { release() {}, query: async () => [[]] }; },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };

// Servicios/controladores reales de negocio reemplazados: acá se prueba la auditoría, no el negocio.
const otService = require(path.join(BACKEND, "src/services/ot.service"));
otService.crearOrden = async () => ({ ordenId: 321 });
otService.cambiarEstado = async (t, id, estado) => {
  if (id === 404) { const e = new Error("Orden no encontrada"); e.statusCode = 404; throw e; }
  return { id, estado };
};
otService.agregarPago = async () => ({ ok: true });
const gestion = require(path.join(BACKEND, "src/controllers/gestion.controller"));
gestion.actualizarMiTaller = async (req, res) => res.status(200).json({ status: "success" });

const authService = require(path.join(BACKEND, "src/services/auth.service"));
authService.login = async () => ({ token: "t", user: { id: 3, taller_id: 1, nombre: "Pepe", rol: "MECANICO" } });
const app = require(path.join(BACKEND, "src/app"));
const audit = require(path.join(BACKEND, "src/services/audit.service"));

const tok = (o) => jwt.sign({ userId: 7, tallerId: 1, rol: "ADMIN", nombre: "Marta Admin", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });
let fails = 0;
const fallidas = [];
const check = (name, cond, extra = "") => {
  if (!cond) { fails += 1; fallidas.push(name); }
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra !== "" ? "  -> " + extra : ""}`);
};
const esperar = () => new Promise((r) => setTimeout(r, 60));

async function main() {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, { token, body, headers } = {}) => {
    const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    await esperar();
    return { status: r.status, body: j };
  };

  console.log("\n== Qué se registra ==");
  let r = await call("PATCH", "/api/ordenes/5/estado", { token: tok(), body: { estado: "LISTO" } });
  check("cambiar estado responde 200", r.status === 200);
  let e = eventos[eventos.length - 1];
  check("queda 1 evento CAMBIAR_ESTADO sobre la orden 5", eventos.length === 1 && e.accion === "CAMBIAR_ESTADO" && e.entidad === "orden" && e.entidad_id === "5");
  check("guarda taller, usuario, nombre y rol", e.taller_id === 1 && e.usuario_id === 7 && e.usuario_nombre === "Marta Admin" && e.rol === "ADMIN");
  check("guarda el nuevo estado en el detalle", JSON.parse(e.detalle).estado === "LISTO");

  r = await call("POST", "/api/ordenes", { token: tok(), body: { vehiculo_id: 3, falla_declarada: "Ruido en frenos", kilometraje_ingreso: 1000 } });
  e = eventos[eventos.length - 1];
  check("crear orden: toma el id de la respuesta (321)", r.status === 201 && e.accion === "CREAR" && e.entidad_id === "321", e && e.entidad_id);

  r = await call("POST", "/api/ordenes/5/pagos", { token: tok(), body: { monto: 15000, metodo_pago: "EFECTIVO" } });
  e = eventos[eventos.length - 1];
  check("cobro: registra monto y método", r.status === 201 && e.accion === "REGISTRAR_COBRO" && JSON.parse(e.detalle).monto === 15000 && JSON.parse(e.detalle).metodo === "EFECTIVO");

  console.log("\n== Qué NO se registra ==");
  let antes = eventos.length;
  r = await call("PATCH", "/api/ordenes/5/estado", { token: tok(), body: { estado: "INVENTADO" } });
  check("validación fallida (400): no se registra", r.status === 400 && eventos.length === antes);
  r = await call("PATCH", "/api/ordenes/404/estado", { token: tok(), body: { estado: "LISTO" } });
  check("error del servicio (404): no se registra", r.status === 404 && eventos.length === antes);
  r = await call("POST", "/api/ordenes/5/pagos", { token: tok({ rol: "MECANICO" }), body: { monto: 100, metodo_pago: "EFECTIVO" } });
  check("mecánico sin permiso (403): no se registra", r.status === 403 && eventos.length === antes);
  r = await call("PATCH", "/api/ordenes/5/estado", { body: { estado: "LISTO" } });
  check("sin sesión (401): no se registra", r.status === 401 && eventos.length === antes);

  console.log("\n== Datos sensibles ==");
  r = await call("PUT", "/api/gestion/mi-taller", { token: tok(), body: { nombre: "Mi Taller", arca_key_pem: "CLAVE-PRIVADA-SECRETA", arca_cert_pem: "CERT-SECRETO", password: "hunter2" } });
  e = eventos[eventos.length - 1];
  const crudo = JSON.stringify(e);
  check("mi-taller: registra qué campos se tocaron", r.status === 200 && e.accion === "ACTUALIZAR" && JSON.parse(e.detalle).campos.includes("nombre"));
  check("mi-taller: ningún valor secreto llega a la base", !/CLAVE-PRIVADA|CERT-SECRETO|hunter2/.test(crudo));
  const limpio = JSON.parse(audit.limpiarDetalle({ ok: "x", password: "p", token_acceso: "t", arca_key_pem: "k", clave: "c", largo: "a".repeat(5000), lista: [1, 2, 3] }));
  check("limpiarDetalle descarta claves sensibles", !("password" in limpio) && !("token_acceso" in limpio) && !("arca_key_pem" in limpio) && !("clave" in limpio));
  check("limpiarDetalle recorta textos largos y reduce listas a su cantidad", limpio.largo.length === 200 && limpio.lista === 3);

  console.log("\n== Multi-taller ==");
  r = await call("PATCH", "/api/ordenes/9/estado", { token: tok({ rol: "SUPERADMIN", tallerId: 1 }), headers: { "x-taller-id": "2" }, body: { estado: "LISTO" } });
  e = eventos[eventos.length - 1];
  check("superadmin operando en el taller 2: el evento queda en el taller 2", e.taller_id === 2 && e.rol === "SUPERADMIN");

  console.log("\n== Si auditar falla, la operación sigue ==");
  fallarInsert = true; antes = eventos.length;
  r = await call("PATCH", "/api/ordenes/5/estado", { token: tok(), body: { estado: "ENTREGADO" } });
  check("con la tabla rota, el cambio de estado igual responde 200", r.status === 200 && eventos.length === antes);
  fallarInsert = false;

  console.log("\n== Consulta del historial ==");
  eventos.push({ id: 99, taller_id: 2, usuario_id: 1, usuario_nombre: "Otro", rol: "ADMIN", accion: "CREAR", entidad: "orden", entidad_id: "1", detalle: null, ip: "1.1.1.1", created_at: "2026-12-08 22:00:00" });
  r = await call("GET", "/api/auditoria", { token: tok() });
  check("admin ve el historial (200)", r.status === 200 && Array.isArray(r.body.data));
  check("solo ve eventos de SU taller", r.body.data.length > 0 && r.body.data.every((x) => x.id !== 99));
  check("el detalle vuelve como objeto", r.body.data.some((x) => x.detalle && typeof x.detalle === "object") || r.body.data.every((x) => x.detalle === null || typeof x.detalle === "object"));
  check("mecánico no puede ver el historial (403)", (await call("GET", "/api/auditoria", { token: tok({ rol: "MECANICO" }) })).status === 403);
  check("sin sesión no puede (401)", (await call("GET", "/api/auditoria")).status === 401);

  const sa = tok({ rol: "SUPERADMIN" });
  check("consola central: un admin de taller no entra (403)", (await call("GET", "/api/superadmin/auditoria", { token: tok() })).status === 403);
  r = await call("GET", "/api/superadmin/auditoria", { token: sa });
  check("consola central: ve los eventos de todos los talleres", r.status === 200 && new Set(r.body.data.map((x) => x.taller_id)).size > 1);
  r = await call("GET", "/api/superadmin/auditoria?taller_id=2", { token: sa });
  check("consola central: puede filtrar un taller", r.body.data.length > 0 && r.body.data.every((x) => x.taller_id === 2));
  r = await call("GET", "/api/auditoria?taller_id=2", { token: tok() });
  check("un admin no puede pedir la auditoría de otro taller", r.body.data.length > 0 && r.body.data.every((x) => x.taller_id === 1));

  consultas.length = 0;
  await call("GET", "/api/auditoria?entidad=orden&entidad_id=5&desde=2026-12-01&hasta=2026-12-31&limit=99999", { token: tok() });
  let q = consultas[0];
  check("el filtro por taller va siempre primero", q.params[0] === 1);
  check("filtros por entidad, id y fechas como parámetros", q.params.includes("orden") && q.params.includes("5") && q.params.includes("2026-12-01 00:00:00") && q.params.includes("2026-12-31 23:59:59"));
  check("el límite se recorta a 200", q.params[q.params.length - 2] === 200);

  consultas.length = 0;
  await call("GET", "/api/auditoria?entidad=" + encodeURIComponent("x' OR '1'='1") + "&desde=2026-01-01'; DROP TABLE auditoria;--", { token: tok() });
  q = consultas[0];
  check("intento de inyección SQL: nunca llega al texto de la consulta", !/DROP|OR '1'/.test(q.sql));
  check("la fecha mal formada se ignora", !q.params.some((p) => /DROP/.test(String(p))));

  console.log("\n== Inicio de sesión ==");
  eventos.length = 0;
  await call("POST", "/api/auth/login", { body: { email: "pepe@taller.com", password: "secreta123" } });
  const login = eventos.find((e) => e.accion === "LOGIN");
  check("el login queda registrado con usuario y taller", login && login.taller_id === 1 && login.usuario_id === 3);
  check("el login no guarda la contraseña", login && !String(login.detalle || "").includes("secreta"));

  server.close();
  assert.equal(fails, 0, `Fallaron ${fails} verificaciones: ${fallidas.join(" | ")}`);
}

test("Auditoría: qué se registra, datos sensibles y consulta del historial", { timeout: 60000 }, async () => {
  await main();
});
