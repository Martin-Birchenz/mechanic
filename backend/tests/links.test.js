// Links públicos: regenerar y anular (base de datos simulada y con estado).
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;

const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

const T2_TOKEN = "OtroTallerTokenOtroTallerToken123";
const ordenes = [
  { id: 1, taller_id: 1, vehiculo_id: 10, token_publico: null, patente: "AB123CD", marca: "Ford", modelo: "Fiesta", estado: "LISTO", cliente_nombre: "Juan Perez", cliente_telefono: "3435123456", total_final: 150000, total_pagado: 100000, saldo_pendiente: 50000, falla: "Ruido" },
  { id: 2, taller_id: 2, vehiculo_id: 20, token_publico: T2_TOKEN, patente: "ZZ999ZZ", marca: "Fiat", modelo: "Uno", estado: "EN_REPARACION", cliente_nombre: "Ana Otra", cliente_telefono: "3434000999", total_final: 1, total_pagado: 0, saldo_pendiente: 1, falla: "otra" },
];
const vehiculos = [
  { id: 10, taller_id: 1, token_publico: null, patente: "AB123CD", marca: "Ford", modelo: "Fiesta", anio: 2015, kilometraje: 90000 },
  { id: 20, taller_id: 2, token_publico: "VehiculoOtroTallerToken123456", patente: "ZZ999ZZ", marca: "Fiat", modelo: "Uno", anio: 2010, kilometraje: 1 },
];
const talleres = {
  "taller-uno": { id: 1, nombre: "Taller Uno", telefono: "3435000000", direccion: "Calle 1", slug: "taller-uno" },
  "taller-dos": { id: 2, nombre: "Taller Dos", telefono: "3434111111", direccion: "Calle 2", slug: "taller-dos" },
};
const tablas = { ordenes_trabajo: ordenes, vehiculos };
const eventos = [];

const filaOrden = (o) => ({
  orden_id: o.id, vehiculo_id: o.vehiculo_id, estado: o.estado, falla_declarada: o.falla,
  total_final: o.total_final, fecha_ingreso: "2026-12-01", fecha_entrega: null,
  patente: o.patente, marca: o.marca, modelo: o.modelo, foto_url: null,
  cliente_nombre: o.cliente_nombre, cliente_telefono: o.cliente_telefono,
  total_pagado: o.total_pagado, saldo_pendiente: o.saldo_pendiente,
  trabajos_realizados: "[]", fotos: "[]",
});

const fakePool = {
  async execute(sql, params = []) {
    if (/FROM talleres\s+WHERE LOWER\(TRIM\(slug\)\)/.test(sql)) {
      const t = talleres[String(params[0]).toLowerCase()];
      return [t ? [t] : []];
    }
    if (/FROM ordenes_trabajo ot/.test(sql) && /INNER JOIN vehiculos v/.test(sql)) {
      const [tallerId, valor] = params;
      const o = ordenes.find((x) => x.taller_id === tallerId && x.token_publico === valor);
      return [o ? [filaOrden(o)] : []];
    }
    return [[]];
  },
  async query(sql, params = []) {
    let m;
    if (/INSERT INTO auditoria/.test(sql)) {
      eventos.push({ taller_id: params[0], rol: params[3], accion: params[4], entidad: params[5], entidad_id: params[6], detalle: params[7] });
      return [{ insertId: eventos.length }];
    }
    if ((m = sql.match(/SELECT token_publico\s+FROM (\w+)\s+WHERE id = \? AND taller_id = \?/))) {
      const fila = tablas[m[1]].find((x) => x.id === params[0] && x.taller_id === params[1]);
      return [fila ? [{ token_publico: fila.token_publico }] : []];
    }
    // Crear el token la primera vez (solo si sigue vacío)
    if ((m = sql.match(/UPDATE (\w+)\s+SET token_publico = \?\s+WHERE id = \? AND taller_id = \? AND token_publico IS NULL/))) {
      const fila = tablas[m[1]].find((x) => x.id === params[1] && x.taller_id === params[2] && !x.token_publico);
      if (fila) fila.token_publico = params[0];
      return [{ affectedRows: fila ? 1 : 0 }];
    }
    // Regenerar: pisa el token existente
    if ((m = sql.match(/UPDATE (\w+)\s+SET token_publico = \?\s+WHERE id = \? AND taller_id = \? AND deleted_at IS NULL/))) {
      const fila = tablas[m[1]].find((x) => x.id === params[1] && x.taller_id === params[2]);
      if (fila) fila.token_publico = params[0];
      return [{ affectedRows: fila ? 1 : 0 }];
    }
    // Anular: deja el token vacío
    if ((m = sql.match(/UPDATE (\w+)\s+SET token_publico = NULL\s+WHERE id = \? AND taller_id = \? AND deleted_at IS NULL/))) {
      const fila = tablas[m[1]].find((x) => x.id === params[0] && x.taller_id === params[1]);
      if (fila) fila.token_publico = null;
      return [{ affectedRows: fila ? 1 : 0 }];
    }
    if (/SELECT slug FROM talleres WHERE id = \?/.test(sql)) {
      const t = Object.values(talleres).find((x) => x.id === params[0]);
      return [t ? [{ slug: t.slug }] : []];
    }
    if (/FROM vehiculos\s+WHERE taller_id = \?\s+AND token_publico = \?/.test(sql)) {
      const v = vehiculos.find((x) => x.taller_id === params[0] && x.token_publico === params[1]);
      return [v ? [v] : []];
    }
    if (/FROM ordenes_trabajo ot\s+WHERE ot\.vehiculo_id = \?/.test(sql)) {
      return [[]];
    }
    return [[]];
  },
  async getConnection() {
    return { release() {}, query: async () => [[]] };
  },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };

const app = require(path.join(BACKEND, "src/app"));

const firmar = (rol, userId) => jwt.sign({ userId, tallerId: 1, rol, nombre: rol }, process.env.JWT_SECRET, { expiresIn: "1h" });
const admin = firmar("ADMIN", 1);
const mecanico = firmar("MECANICO", 2);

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
  let ipN = 0;
  const call = async (method, url, tok) => {
    const headers = { "Content-Type": "application/json", "X-Forwarded-For": `172.20.0.${++ipN}` };
    if (tok) headers.Authorization = `Bearer ${tok}`;
    const res = await fetch(base + url, { method, headers });
    let json = {};
    try { json = await res.json(); } catch {}
    await esperar();
    return { status: res.status, json };
  };

  for (const caso of [
    { nombre: "orden", id: 1, otroTaller: 2, crear: "/api/ordenes/1/link-publico", regenerar: "/api/ordenes/1/link-publico/regenerar", anular: "/api/ordenes/1/link-publico", otroRegenerar: "/api/ordenes/2/link-publico/regenerar", otroAnular: "/api/ordenes/2/link-publico", publica: (t) => `/api/public/taller-uno/seguimiento/${t}`, tabla: ordenes, entidad: "orden" },
    { nombre: "historial del vehículo", id: 10, otroTaller: 20, crear: "/api/clientes-vehiculos/10/link-historial", regenerar: "/api/clientes-vehiculos/10/link-historial/regenerar", anular: "/api/clientes-vehiculos/10/link-historial", otroRegenerar: "/api/clientes-vehiculos/20/link-historial/regenerar", otroAnular: "/api/clientes-vehiculos/20/link-historial", publica: (t) => `/api/public/taller-uno/historial/${t}`, tabla: vehiculos, entidad: "vehiculo" },
  ]) {
    console.log(`\n== Link de ${caso.nombre} ==`);
    let r = await call("POST", caso.crear, admin);
    const tokenA = r.json?.data?.token;
    check("se crea el link la primera vez", r.status === 200 && /^[A-Za-z0-9_-]{20,64}$/.test(tokenA || ""), r.status);
    r = await call("GET", caso.publica(tokenA));
    check("el link funciona", r.status === 200, r.status);
    r = await call("POST", caso.crear, admin);
    check("pedirlo de nuevo devuelve el MISMO link (no cambia solo)", r.json?.data?.token === tokenA);

    r = await call("POST", caso.regenerar, mecanico);
    check("el mecánico no puede regenerar (403)", r.status === 403, r.status);
    r = await call("DELETE", caso.anular, mecanico);
    check("el mecánico no puede anular (403)", r.status === 403, r.status);
    r = await call("GET", caso.publica(tokenA));
    check("tras los intentos rechazados, el link sigue funcionando", r.status === 200, r.status);
    r = await call("POST", caso.regenerar);
    check("sin sesión no se puede (401)", r.status === 401, r.status);

    r = await call("POST", caso.regenerar, admin);
    const tokenB = r.json?.data?.token;
    check("el administrador regenera: devuelve un link distinto", r.status === 200 && tokenB && tokenB !== tokenA, r.status);
    check("la ruta devuelta usa el token nuevo", r.json?.data?.ruta?.endsWith(tokenB));
    r = await call("GET", caso.publica(tokenA));
    check("el link VIEJO deja de funcionar (404)", r.status === 404, r.status);
    r = await call("GET", caso.publica(tokenB));
    check("el link NUEVO funciona", r.status === 200, r.status);

    const ajenoAntes = caso.tabla.find((x) => x.id === caso.otroTaller).token_publico;
    r = await call("POST", caso.otroRegenerar, admin);
    check("no se puede regenerar el de OTRO taller (404)", r.status === 404, r.status);
    r = await call("DELETE", caso.otroAnular, admin);
    check("no se puede anular el de OTRO taller (404)", r.status === 404, r.status);
    check("el link del otro taller quedó intacto", caso.tabla.find((x) => x.id === caso.otroTaller).token_publico === ajenoAntes);
    r = await call("POST", caso.regenerar.replace(`/${caso.id}/`, "/abc/"), admin);
    check("id inválido (400)", r.status === 400, r.status);

    r = await call("DELETE", caso.anular, admin);
    check("el administrador anula el link (200)", r.status === 200, r.status);
    r = await call("GET", caso.publica(tokenB));
    check("el link anulado deja de funcionar (404)", r.status === 404, r.status);
    r = await call("POST", caso.crear, admin);
    const tokenC = r.json?.data?.token;
    check("si después se pide un link, sale uno nuevo (nunca el anulado)", r.status === 200 && tokenC && tokenC !== tokenB && tokenC !== tokenA);
    r = await call("GET", caso.publica(tokenC));
    check("y ese funciona", r.status === 200, r.status);
  }

  console.log("\n== Historial de movimientos ==");
  const regeneraciones = eventos.filter((e) => e.accion === "REGENERAR_LINK_PUBLICO");
  const anulaciones = eventos.filter((e) => e.accion === "REVOCAR_LINK_PUBLICO");
  check("se registran las regeneraciones (orden y vehículo)", regeneraciones.length === 2 && regeneraciones.some((e) => e.entidad === "orden") && regeneraciones.some((e) => e.entidad === "vehiculo"));
  check("se registran las anulaciones (orden y vehículo)", anulaciones.length === 2);
  check("solo quedan registrados los intentos exitosos del administrador", [...regeneraciones, ...anulaciones].every((e) => e.rol === "ADMIN" && e.taller_id === 1));

  server.close();
  assert.equal(fails, 0, `Fallaron ${fails} verificaciones: ${fallidas.join(" | ")}`);
}

test("Links públicos: regenerar y anular invalidan el link anterior", { timeout: 60000 }, async () => {
  await main();
});
