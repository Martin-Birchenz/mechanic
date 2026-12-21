// Prueba de integración del portal público (base de datos simulada y con estado).
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;

const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

// ---------- Datos simulados ----------
const T2_TOKEN = "OtroTallerTokenOtroTallerToken123";
const ordenes = [
  { id: 1, taller_id: 1, vehiculo_id: 10, token_publico: null, patente: "AB123CD", marca: "Ford", modelo: "Fiesta", estado: "LISTO", cliente_nombre: "Juan Perez", cliente_telefono: "+54 9 3435 123456", total_final: 150000, total_pagado: 100000, saldo_pendiente: 50000, falla: "Ruido en el tren delantero" },
  { id: 2, taller_id: 2, vehiculo_id: 20, token_publico: T2_TOKEN, patente: "ZZ999ZZ", marca: "Fiat", modelo: "Uno", estado: "EN_REPARACION", cliente_nombre: "Ana Otra", cliente_telefono: "3434000999", total_final: 1, total_pagado: 0, saldo_pendiente: 1, falla: "otra" },
  { id: 3, taller_id: 1, vehiculo_id: 30, token_publico: null, patente: "NP000AA", marca: "VW", modelo: "Gol", estado: "INGRESADO", cliente_nombre: "Sin Tel", cliente_telefono: null, total_final: 10, total_pagado: 0, saldo_pendiente: 10, falla: "x" },
];
ordenes.push(
  { id: 4, taller_id: 1, vehiculo_id: 40, token_publico: null, patente: "OL000DD", marca: "Fiat", modelo: "Palio", estado: "ENTREGADO", fecha_entrega: "2025-01-05", cliente_nombre: "Viejo", cliente_telefono: "3430000000", total_final: 1, total_pagado: 1, saldo_pendiente: 0, falla: "x" },
  { id: 5, taller_id: 1, vehiculo_id: 50, token_publico: null, patente: "RE111CC", marca: "Fiat", modelo: "Argo", estado: "ENTREGADO", fecha_entrega: new Date(Date.now() - 5 * 86400000).toISOString(), cliente_nombre: "Reciente", cliente_telefono: "3430000001", total_final: 1, total_pagado: 1, saldo_pendiente: 0, falla: "x" },
);
const vehiculos = [
  { id: 10, taller_id: 1, token_publico: null, patente: "AB123CD", marca: "Ford", modelo: "Fiesta", anio: 2015, kilometraje: 90000 },
  { id: 20, taller_id: 2, token_publico: null, patente: "ZZ999ZZ", marca: "Fiat", modelo: "Uno", anio: 2010, kilometraje: 1 },
];
const talleres = {
  "taller-uno": { id: 1, nombre: "Taller Uno", telefono: "3435000000", direccion: "Calle 1", slug: "taller-uno" },
  "taller-dos": { id: 2, nombre: "Taller Dos", telefono: "3434111111", direccion: "Calle 2", slug: "taller-dos" },
};
const tablas = { ordenes_trabajo: ordenes, vehiculos };

const filaOrden = (o) => ({
  orden_id: o.id, vehiculo_id: o.vehiculo_id, estado: o.estado, falla_declarada: o.falla,
  total_final: o.total_final, fecha_ingreso: o.fecha_entrega || "2026-12-01", fecha_entrega: o.fecha_entrega || null,
  patente: o.patente, marca: o.marca, modelo: o.modelo, foto_url: null,
  cliente_nombre: o.cliente_nombre, cliente_telefono: o.cliente_telefono,
  total_pagado: o.total_pagado, saldo_pendiente: o.saldo_pendiente,
  trabajos_realizados: JSON.stringify([{ descripcion: "Amortiguador", cantidad: 2, precio_unitario: 1000, subtotal: 2000 }]),
  fotos: JSON.stringify([{ id: 1, url: "https://x/y.jpg", etiqueta: "antes" }]),
});

const fakePool = {
  async execute(sql, params = []) {
    if (/FROM talleres\s+WHERE LOWER\(TRIM\(slug\)\)/.test(sql)) {
      const t = talleres[String(params[0]).toLowerCase()];
      return [t ? [t] : []];
    }
    if (/FROM ordenes_trabajo ot/.test(sql) && /INNER JOIN vehiculos v/.test(sql)) {
      const [tallerId, valor] = params;
      let o;
      if (/ot\.token_publico = \?/.test(sql)) {
        o = ordenes.find((x) => x.taller_id === tallerId && x.token_publico === valor);
      } else {
        const limpia = String(valor).toUpperCase().replace(/\s+/g, "");
        o = ordenes.find((x) => x.taller_id === tallerId && x.patente === limpia);
      }
      return [o ? [filaOrden(o)] : []];
    }
    return [[]];
  },
  async query(sql, params = []) {
    let m;
    if ((m = sql.match(/SELECT token_publico\s+FROM (\w+)\s+WHERE id = \? AND taller_id = \?/))) {
      const fila = tablas[m[1]].find((x) => x.id === params[0] && x.taller_id === params[1]);
      return [fila ? [{ token_publico: fila.token_publico }] : []];
    }
    if ((m = sql.match(/UPDATE (\w+)\s+SET token_publico = \?/))) {
      const fila = tablas[m[1]].find((x) => x.id === params[1] && x.taller_id === params[2] && !x.token_publico);
      if (fila) fila.token_publico = params[0];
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
      return [[{ orden_id: 1, estado: "ENTREGADO", falla_declarada: "x", kilometraje_ingreso: 1, fecha_ingreso: "2026-01-01", fecha_entrega: "2026-01-02", repuestos: "[]" }]];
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
const portalService = require(path.join(BACKEND, "src/services/portal.service"));

const adminTaller1 = jwt.sign({ userId: 1, tallerId: 1, rol: "ADMIN" }, process.env.JWT_SECRET, { expiresIn: "1h" });
const mecTaller1 = jwt.sign({ userId: 2, tallerId: 1, rol: "MECANICO" }, process.env.JWT_SECRET, { expiresIn: "1h" });

let fails = 0;
const fallidas = [];
const check = (name, cond, extra = "") => {
  if (!cond) { fails += 1; fallidas.push(name); }
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra !== "" ? "  -> " + extra : ""}`);
};

async function main() {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let ipN = 0;
  const call = async (method, url, { tok, body, ip } = {}) => {
    const headers = { "Content-Type": "application/json", "X-Forwarded-For": ip || `172.16.0.${++ipN}` };
    if (tok) headers.Authorization = `Bearer ${tok}`;
    const res = await fetch(base + url, { method, headers, body: body !== undefined && !["GET", "HEAD"].includes(method) ? JSON.stringify(body) : undefined });
    let json = {};
    try { json = await res.json(); } catch {}
    return { status: res.status, json, texto: JSON.stringify(json), headers: res.headers };
  };

  console.log("\n== Solo por patente: únicamente el estado ==");
  let r = await call("GET", "/api/public/taller-uno/patente/AB123CD");
  check("responde 200", r.status === 200, r.status);
  check("trae el estado", r.json?.data?.orden?.estado === "LISTO");
  check("marca el detalle como NO completo", r.json?.data?.detalle_completo === false);
  const prohibidos = ["total", "saldo", ":50000", ":150000", "trabajos", "Amortiguador", "fotos", "y.jpg", "Juan", "Perez", "3456", "123456", "cliente", "Ruido", "falla", "historial_token", "orden_id", "\"id\""];
  const filtrados = prohibidos.filter((p) => r.texto.includes(p));
  check("no filtra importes, fotos, repuestos, falla ni datos del cliente", filtrados.length === 0, filtrados.join(",") || "limpio");
  r = await call("GET", "/api/public/taller-uno/patente/ZZ999ZZ");
  check("patente de OTRO taller bajo este slug -> 404", r.status === 404, r.status);
  r = await call("GET", "/api/public/taller-uno/patente/%27%20OR%201%3D1");
  check("patente con caracteres raros -> 400 (no llega a la base)", r.status === 400, r.status);

  console.log("\n== Patente + 4 dígitos (vía legacy, solo si se reactiva) ==");
  process.env.PORTAL_DETALLE_POR_CELULAR = "true";
  r = await call("POST", "/api/public/taller-uno/patente/AB123CD/detalle", { body: { ultimos4: "0000" } });
  check("dígitos incorrectos -> 403", r.status === 403, r.status);
  check("el 403 no revela datos", !/Juan|50000|3456/.test(r.texto));
  r = await call("POST", "/api/public/taller-uno/patente/AB123CD/detalle", { body: {} });
  check("sin dígitos -> 400", r.status === 400, r.status);
  r = await call("POST", "/api/public/taller-uno/patente/AB123CD/detalle", { body: { ultimos4: "12" } });
  check("menos de 4 dígitos -> 400", r.status === 400, r.status);
  r = await call("POST", "/api/public/taller-uno/patente/AB123CD/detalle", { body: { ultimos4: "abcd" } });
  check("letras en vez de dígitos -> 400", r.status === 400, r.status);
  r = await call("POST", "/api/public/taller-uno/patente/NP000AA/detalle", { body: { ultimos4: "0000" } });
  check("cliente sin celular cargado: nunca coincide -> 403", r.status === 403, r.status);
  r = await call("POST", "/api/public/taller-uno/patente/AB123CD/detalle", { body: { ultimos4: "3456" } });
  check("dígitos correctos -> 200 con detalle completo", r.status === 200 && r.json.data.detalle_completo === true && r.json.data.orden.total === 150000 && r.json.data.orden.saldo_pendiente === 50000, r.status);
  check("incluye repuestos y fotos", r.json?.data?.orden?.trabajos?.length === 1 && r.json?.data?.orden?.fotos?.length === 1);
  check("no incluye teléfono ni nombre del cliente", !/Juan|Perez|3435 123456|123456/.test(r.texto));
  check("entrega un historial_token válido", typeof r.json?.data?.historial_token === "string" && r.json.data.historial_token.length >= 20);
  const historialToken = r.json?.data?.historial_token;

  console.log("\n== Bloqueo por patente (da igual la IP) ==");
  const codes = [];
  for (let i = 0; i < 7; i += 1) {
    const x = await call("POST", "/api/public/taller-uno/patente/AB123CD/detalle", { body: { ultimos4: String(1000 + i) } });
    codes.push(x.status);
  }
  // Ya hubo 3 fallos antes (0000 + 2 de validación no cuentan como 4xx? sí cuentan: son 4xx)
  check("tras varios fallos la patente queda bloqueada (429) aunque cambie la IP", codes.includes(429), codes.join(","));
  r = await call("POST", "/api/public/taller-uno/patente/AB123CD/detalle", { body: { ultimos4: "3456" } });
  check("bloqueada: ni los dígitos correctos pasan desde otra IP", r.status === 429, r.status);
  r = await call("POST", "/api/public/taller-uno/patente/NP000AA/detalle", { body: { ultimos4: "0000" } });
  check("otra patente NO queda bloqueada por eso (sigue en 403)", r.status === 403, r.status);

  delete process.env.PORTAL_DETALLE_POR_CELULAR;
  console.log("\n== Por defecto: patente + 4 dígitos ya NO da detalle ==");
  r = await call("POST", "/api/public/taller-uno/patente/NP000AA/detalle", { body: { ultimos4: "0000" } });
  check("apagado: 403 que manda a pedir el link", r.status === 403 && /link personal/.test(r.json.message), r.status);
  r = await call("POST", "/api/public/taller-uno/patente/AB123CD/detalle", { body: { ultimos4: "3456" } });
  check("apagado: ni con los dígitos correctos entrega datos", [403, 429].includes(r.status) && !/50000|Juan|150000/.test(r.texto), r.status);

  console.log("\n== Link único por orden (admin) ==");
  r = await call("POST", "/api/ordenes/1/link-publico");
  check("sin sesión -> 401", r.status === 401, r.status);
  r = await call("POST", "/api/ordenes/2/link-publico", { tok: adminTaller1 });
  check("orden de OTRO taller -> 404", r.status === 404, r.status);
  r = await call("POST", "/api/ordenes/abc/link-publico", { tok: adminTaller1 });
  check("id inválido -> 400", r.status === 400, r.status);
  r = await call("POST", "/api/ordenes/1/link-publico", { tok: mecTaller1 });
  check("MECANICO también puede generar el link -> 200", r.status === 200, r.status);
  const token1 = r.json?.data?.token;
  check("ruta con slug y token", r.json?.data?.ruta === `/p/taller-uno/seguimiento/${token1}`, r.json?.data?.ruta);
  check("token largo y aleatorio (>= 32 caracteres)", typeof token1 === "string" && token1.length >= 32, token1?.length);
  r = await call("POST", "/api/ordenes/1/link-publico", { tok: adminTaller1 });
  check("pedirlo de nuevo devuelve el MISMO token", r.json?.data?.token === token1);

  console.log("\n== Detalle por link ==");
  r = await call("GET", `/api/public/taller-uno/seguimiento/${token1}`);
  check("token válido -> 200 con detalle completo", r.status === 200 && r.json.data.detalle_completo === true && r.json.data.orden.total === 150000, r.status);
  check("el link también entrega historial_token", r.json?.data?.historial_token === historialToken);
  r = await call("GET", `/api/public/taller-dos/seguimiento/${token1}`);
  check("token de un taller usado bajo el slug de otro -> 404", r.status === 404, r.status);
  r = await call("GET", `/api/public/taller-uno/seguimiento/${T2_TOKEN}`);
  check("token de OTRO taller bajo este slug -> 404", r.status === 404, r.status);
  r = await call("GET", `/api/public/taller-uno/seguimiento/${token1.slice(0, -1)}${token1.endsWith("X") ? "Y" : "X"}`);
  check("token con un carácter cambiado -> 404", r.status === 404, r.status);
  r = await call("GET", "/api/public/taller-uno/seguimiento/AB123CD");
  check("una patente NO sirve como token -> 404", r.status === 404, r.status);
  r = await call("GET", "/api/public/taller-uno/seguimiento/corto");
  check("token mal formado -> 404", r.status === 404, r.status);
  const iguales = [r].every((x) => x.json?.message === "Link inválido o vencido. Pedile al taller que te envíe uno nuevo.");
  check("el mensaje de error es genérico (no revela si existe)", iguales, r.json?.message);

  console.log("\n== Historial por link del vehículo ==");
  r = await call("POST", "/api/clientes-vehiculos/10/link-historial", { tok: adminTaller1 });
  check("genera el link del historial -> 200", r.status === 200 && r.json.data.ruta === `/p/taller-uno/historial/${r.json.data.token}`, r.status);
  const tokenVeh = r.json?.data?.token;
  check("es el mismo token que entregó el detalle", tokenVeh === historialToken);
  r = await call("POST", "/api/clientes-vehiculos/20/link-historial", { tok: adminTaller1 });
  check("vehículo de OTRO taller -> 404", r.status === 404, r.status);
  r = await call("GET", `/api/public/taller-uno/historial/${tokenVeh}`);
  check("token del vehículo -> 200 con el historial", r.status === 200 && Array.isArray(r.json.data.historial), r.status);
  r = await call("GET", "/api/public/taller-uno/historial/AB123CD");
  check("el link viejo con la PATENTE ya no funciona -> 404", r.status === 404, r.status);
  r = await call("GET", `/api/public/taller-dos/historial/${tokenVeh}`);
  check("token de vehículo bajo el slug de otro taller -> 404", r.status === 404, r.status);

  console.log("\n== Links personales: no se cachean y se frena a quien prueba tokens ==");
  {
    const tokenOk = ordenes[0].token_publico;
    r = await call("GET", `/api/public/taller-uno/seguimiento/${tokenOk}`, { ip: "10.9.9.9" });
    check("link válido: Cache-Control no-store y sin referer", r.status === 200 && r.headers.get("cache-control") === "no-store" && r.headers.get("referrer-policy") === "no-referrer", r.status);
    let ultimo = 0;
    for (let i = 0; i < 40; i += 1) {
      ultimo = (await call("GET", `/api/public/taller-uno/seguimiento/${"x".repeat(30)}${i}`, { ip: "10.8.8.8" })).status;
    }
    check("probar links al azar desde una IP termina en 429", ultimo === 429, ultimo);
    r = await call("GET", `/api/public/taller-uno/seguimiento/${tokenOk}`, { ip: "10.8.8.8" });
    check("esa IP bloqueada no entra ni con un link bueno", r.status === 429, r.status);
    r = await call("GET", `/api/public/taller-uno/seguimiento/${tokenOk}`, { ip: "10.7.7.7" });
    check("otra IP con link bueno entra normal", r.status === 200, r.status);
  }

  console.log("\n== Bot de WhatsApp (sin API de IA, camino de respaldo) ==");
  let b = await portalService.procesarMensajeWhatsApp("taller-uno", { telefono: "5493435999999", mensaje: "AB123CD" });
  check("desde un celular desconocido: no dice nombre ni saldo", !/Juan|Perez|50000|Saldo/.test(b.reply), b.reply);
  check("igual informa el estado", /LISTO/.test(b.reply));
  b = await portalService.procesarMensajeWhatsApp("taller-uno", { telefono: "5493435123456", mensaje: "AB123CD" });
  check("desde el celular registrado: sí saluda y da el saldo", /Juan/.test(b.reply) && /50000/.test(b.reply), b.reply);

  server.close();
  assert.equal(fails, 0, `Fallaron ${fails} verificaciones: ${fallidas.join(" | ")}`);
}

test("Portal público: links únicos, verificación por celular y WhatsApp", { timeout: 60000 }, async () => {
  await main();
});

test("Consulta pública por patente: órdenes entregadas viejas no se muestran y Turnstile se exige si está configurado", { timeout: 60000 }, async () => {
  const app = require(path.join(BACKEND, "src/app"));
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/public/taller-uno/patente`;
  const fetchReal = global.fetch;
  let verificaciones = 0;
  global.fetch = (url, opts) => {
    if (String(url).includes("challenges.cloudflare.com")) {
      verificaciones += 1;
      const ok = String(opts.body).includes("response=bueno");
      return Promise.resolve({ json: async () => ({ success: ok }) });
    }
    return fetchReal(url, opts);
  };
  let n = 100;
  const get = async (pat, headers = {}) => {
    const r = await fetchReal(`${base}/${pat}`, { headers: { "X-Forwarded-For": `10.50.0.${++n}`, ...headers } });
    return { status: r.status, cache: r.headers.get("cache-control"), body: await r.json().catch(() => ({})) };
  };
  try {
    let r = await get("RE111CC");
    assert.equal(r.status, 200, "entregada hace pocos días: se ve");
    assert.equal(r.cache, "no-store");
    r = await get("OL000DD");
    assert.equal(r.status, 404, "entregada hace más de 30 días: no se muestra");

    process.env.TURNSTILE_SECRET_KEY = "secreto";
    r = await get("RE111CC");
    assert.equal(r.status, 403, "sin verificación anti-robots no pasa");
    r = await get("RE111CC", { "X-Turnstile-Token": "malo" });
    assert.equal(r.status, 403);
    r = await get("RE111CC", { "X-Turnstile-Token": "bueno" });
    assert.equal(r.status, 200);
    assert.equal(verificaciones, 2);

    // Si Cloudflare no responde, se deja pasar (los límites siguen activos)
    global.fetch = (url, opts) => String(url).includes("challenges.cloudflare.com") ? Promise.reject(new Error("sin red")) : fetchReal(url, opts);
    r = await get("RE111CC", { "X-Turnstile-Token": "bueno" });
    assert.equal(r.status, 200);
  } finally {
    delete process.env.TURNSTILE_SECRET_KEY;
    global.fetch = fetchReal;
    server.close();
  }
});
