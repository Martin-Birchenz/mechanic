// Aprobación de presupuestos online: link único, el cliente ve y responde (base simulada con estado).
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;

const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

const hace = (dias) => new Date(Date.now() - dias * 24 * 60 * 60 * 1000);
const base = { token_publico: null, respuesta_cliente: null, respuesta_comentario: null, respondido_at: null, validez_dias: 15, total_mano_obra: 50000, total_repuestos: 30000, total_final: 80000 };
const presupuestos = [
  { ...base, id: 1, taller_id: 1, vehiculo_id: 10, estado: "PENDIENTE", falla_declarada: "Cambio de distribución", created_at: hace(2), observaciones: "NOTA INTERNA: el cliente es complicado" },
  { ...base, id: 2, taller_id: 1, vehiculo_id: 10, estado: "PENDIENTE", falla_declarada: "Frenos", created_at: hace(40) }, // vencido
  { ...base, id: 3, taller_id: 1, vehiculo_id: 10, estado: "APROBADO", falla_declarada: "Service", created_at: hace(1), orden_generada_id: 9 },
  { ...base, id: 4, taller_id: 1, vehiculo_id: 10, estado: "PENDIENTE", falla_declarada: "Embrague", created_at: hace(1) },
  { ...base, id: 5, taller_id: 1, vehiculo_id: 10, estado: "PENDIENTE", falla_declarada: "Amortiguadores", created_at: hace(1) },
  { ...base, id: 6, taller_id: 2, vehiculo_id: 20, estado: "PENDIENTE", falla_declarada: "De otro taller", created_at: hace(1), token_publico: "TokenDelOtroTallerTokenDelOtro1234" },
];
const vehiculos = { 10: { patente: "AB123CD", marca: "Ford", modelo: "Fiesta" }, 20: { patente: "ZZ999ZZ", marca: "Fiat", modelo: "Uno" } };
const talleres = {
  "taller-uno": { id: 1, nombre: "Taller Uno", telefono: "3435000000", direccion: "Calle 1", slug: "taller-uno", logo_url: null },
  "taller-dos": { id: 2, nombre: "Taller Dos", telefono: "3434111111", direccion: "Calle 2", slug: "taller-dos", logo_url: null },
};
const items = [{ descripcion: "Kit de distribución", cantidad: 1, precio_unitario: 30000, subtotal: 30000 }];
const eventos = [];

const fakePool = {
  async execute(sql, params = []) {
    if (/FROM talleres\s+WHERE LOWER\(TRIM\(slug\)\)/.test(sql)) {
      const t = talleres[String(params[0]).toLowerCase()];
      return [t ? [t] : []];
    }
    return [[]];
  },
  async query(sql, params = []) {
    let m;
    if (/INSERT INTO auditoria/.test(sql)) {
      eventos.push({ taller_id: params[0], usuario_nombre: params[2], rol: params[3], accion: params[4], entidad: params[5], entidad_id: params[6], detalle: params[7] });
      return [{ insertId: eventos.length }];
    }
    if (/SELECT slug FROM talleres WHERE id = \?/.test(sql)) {
      const t = Object.values(talleres).find((x) => x.id === params[0]);
      return [t ? [{ slug: t.slug }] : []];
    }
    if ((m = sql.match(/SELECT token_publico\s+FROM presupuestos\s+WHERE id = \? AND taller_id = \?/))) {
      assert.ok(!/deleted_at/.test(sql), "presupuestos no tiene deleted_at");
      const f = presupuestos.find((x) => x.id === params[0] && x.taller_id === params[1]);
      return [f ? [{ token_publico: f.token_publico }] : []];
    }
    if (/UPDATE presupuestos\s+SET token_publico = \?\s+WHERE id = \? AND taller_id = \? AND token_publico IS NULL/.test(sql)) {
      const f = presupuestos.find((x) => x.id === params[1] && x.taller_id === params[2] && !x.token_publico);
      if (f) f.token_publico = params[0];
      return [{ affectedRows: f ? 1 : 0 }];
    }
    if (/UPDATE presupuestos\s+SET token_publico = \?\s+WHERE id = \? AND taller_id = \?\s*$/.test(sql.trim())) {
      assert.ok(!/deleted_at/.test(sql));
      const f = presupuestos.find((x) => x.id === params[1] && x.taller_id === params[2]);
      if (f) f.token_publico = params[0];
      return [{ affectedRows: f ? 1 : 0 }];
    }
    if (/UPDATE presupuestos\s+SET token_publico = NULL/.test(sql)) {
      assert.ok(!/deleted_at/.test(sql));
      const f = presupuestos.find((x) => x.id === params[0] && x.taller_id === params[1]);
      if (f) f.token_publico = null;
      return [{ affectedRows: f ? 1 : 0 }];
    }
    // Vista pública por token
    if (/FROM presupuestos p\s+INNER JOIN vehiculos v[\s\S]*p\.token_publico = \?/.test(sql)) {
      const f = presupuestos.find((x) => x.taller_id === params[0] && x.token_publico === params[1]);
      if (!f) return [[]];
      return [[{ ...f, ...vehiculos[f.vehiculo_id], items: JSON.stringify(items) }]];
    }
    // Respuesta del cliente (condicional)
    if (/UPDATE presupuestos\s+SET respuesta_cliente = \?/.test(sql)) {
      const [respuesta, comentario, id, tallerId, token] = params;
      const f = presupuestos.find((x) => x.id === id && x.taller_id === tallerId && x.token_publico === token && x.estado === "PENDIENTE" && !x.respuesta_cliente);
      if (f) { f.respuesta_cliente = respuesta; f.respuesta_comentario = comentario; f.respondido_at = new Date(); }
      return [{ affectedRows: f ? 1 : 0 }];
    }
    // Listado del taller
    if (/FROM presupuestos p\s+INNER JOIN vehiculos v ON p\.vehiculo_id = v\.id\s+INNER JOIN clientes c/.test(sql)) {
      return [presupuestos.filter((x) => x.taller_id === params[0]).map((x) => ({ ...x, ...vehiculos[x.vehiculo_id], cliente_nombre: "Juan Perez", cliente_telefono: "3435123456", items: "[]" }))];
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

const firmar = (rol) => jwt.sign({ userId: rol === "ADMIN" ? 1 : 2, tallerId: 1, rol, nombre: rol }, process.env.JWT_SECRET, { expiresIn: "1h" });
const admin = firmar("ADMIN");
const mecanico = firmar("MECANICO");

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
  const call = async (method, url, { tok, body } = {}) => {
    const headers = { "Content-Type": "application/json", "X-Forwarded-For": `172.30.0.${++ipN}` };
    if (tok) headers.Authorization = `Bearer ${tok}`;
    const res = await fetch(base + url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    let json = {};
    try { json = await res.json(); } catch {}
    await esperar();
    return { status: res.status, json, texto: JSON.stringify(json) };
  };
  const link = async (id, tok = admin) => (await call("POST", `/api/presupuestos/${id}/link-publico`, { tok })).json?.data;
  const ver = (tok, slug = "taller-uno") => call("GET", `/api/public/${slug}/presupuesto/${tok}`);
  const responder = (tok, body, slug = "taller-uno") => call("POST", `/api/public/${slug}/presupuesto/${tok}/respuesta`, { body });

  console.log("\n== Link del presupuesto (taller) ==");
  let r = await call("POST", "/api/presupuestos/1/link-publico", { tok: mecanico });
  const t1 = r.json?.data?.token;
  check("el mecánico puede generar el link", r.status === 200 && /^[A-Za-z0-9_-]{20,64}$/.test(t1 || ""), r.status);
  check("la ruta apunta a /p/<slug>/presupuesto/<token>", r.json?.data?.ruta === `/p/taller-uno/presupuesto/${t1}`);
  check("pedirlo otra vez devuelve el mismo link", (await link(1)).token === t1);
  r = await call("POST", "/api/presupuestos/1/link-publico");
  check("sin sesión: 401", r.status === 401);
  r = await call("POST", "/api/presupuestos/6/link-publico", { tok: admin });
  check("presupuesto de OTRO taller: 404", r.status === 404, r.status);

  console.log("\n== Lo que ve el cliente ==");
  r = await ver(t1);
  check("el link abre el presupuesto (200)", r.status === 200, r.status);
  const p = r.json?.data?.presupuesto;
  check("muestra trabajo, ítems, mano de obra y total", p?.trabajo === "Cambio de distribución" && p?.items?.length === 1 && p?.mano_obra === 50000 && p?.total === 80000);
  check("muestra la patente y el nombre del taller", r.json?.data?.vehiculo?.patente === "AB123CD" && r.json?.data?.taller?.nombre === "Taller Uno");
  check("no está vencido ni respondido", p?.vencido === false && p?.respuesta === null);
  check("no filtra teléfono del cliente, notas internas ni costos", !/3435123456|NOTA INTERNA|Juan|costo/i.test(r.texto), "limpio");
  check("otro taller con el mismo token: 404", (await ver(t1, "taller-dos")).status === 404);
  check("token del OTRO taller bajo este slug: 404", (await ver("TokenDelOtroTallerTokenDelOtro1234")).status === 404);
  check("token inventado: 404", (await ver("A".repeat(30))).status === 404);
  check("token con formato inválido: 404", (await ver("corto")).status === 404);
  check("slug inexistente: 404", (await ver(t1, "no-existe")).status === 404);

  console.log("\n== El cliente responde ==");
  r = await responder(t1, { respuesta: "ACEPTADO", comentario: "Dale, avancen" });
  check("acepta (200)", r.status === 200 && r.json?.data?.respuesta === "ACEPTADO", r.status);
  check("queda guardada la respuesta, con comentario y fecha", presupuestos[0].respuesta_cliente === "ACEPTADO" && presupuestos[0].respuesta_comentario === "Dale, avancen" && presupuestos[0].respondido_at);
  check("el estado del presupuesto NO cambia solo (lo confirma el taller)", presupuestos[0].estado === "PENDIENTE");
  r = await responder(t1, { respuesta: "RECHAZADO" });
  check("no puede cambiar de opinión por el link (409)", r.status === 409 && presupuestos[0].respuesta_cliente === "ACEPTADO", r.status);
  r = await ver(t1);
  check("al reabrir el link ve su respuesta", r.json?.data?.presupuesto?.respuesta?.valor === "ACEPTADO" && r.json?.data?.presupuesto?.respuesta?.comentario === "Dale, avancen");

  const t4 = (await link(4)).token;
  r = await responder(t4, { respuesta: "RECHAZADO", comentario: "Muy caro" });
  check("rechaza con comentario (200)", r.status === 200 && presupuestos[3].respuesta_cliente === "RECHAZADO" && presupuestos[3].estado === "PENDIENTE", r.status);

  console.log("\n== Casos que no deben dejar responder ==");
  const t2 = (await link(2)).token;
  check("presupuesto vencido: se ve como vencido", (await ver(t2)).json?.data?.presupuesto?.vencido === true);
  r = await responder(t2, { respuesta: "ACEPTADO" });
  check("presupuesto vencido: no se puede aceptar (409)", r.status === 409 && !presupuestos[1].respuesta_cliente, r.status);
  const t3 = (await link(3)).token;
  r = await responder(t3, { respuesta: "ACEPTADO" });
  check("ya convertido en orden por el taller: no se puede responder (409)", r.status === 409 && !presupuestos[2].respuesta_cliente, r.status);
  const t5 = (await link(5)).token;
  r = await responder(t5, { respuesta: "TAL_VEZ" });
  check("respuesta inválida: 400", r.status === 400 && !presupuestos[4].respuesta_cliente, r.status);
  r = await responder(t5, { respuesta: "ACEPTADO", comentario: "x".repeat(301) });
  check("comentario de más de 300 caracteres: 400", r.status === 400 && !presupuestos[4].respuesta_cliente, r.status);
  r = await responder(t5, {});
  check("sin respuesta: 400", r.status === 400);
  r = await responder("TokenDelOtroTallerTokenDelOtro1234", { respuesta: "ACEPTADO" });
  check("no se puede responder el presupuesto de otro taller (404)", r.status === 404 && !presupuestos[5].respuesta_cliente, r.status);
  r = await responder(t5, { respuesta: "ACEPTADO", comentario: "<script>alert(1)</script>" });
  check("un comentario con código se guarda como texto (se escapa al mostrarlo)", r.status === 200 && presupuestos[4].respuesta_comentario === "<script>alert(1)</script>");

  console.log("\n== Lo que ve el taller ==");
  r = await call("GET", "/api/presupuestos", { tok: admin });
  const lista = r.json?.data || [];
  const lista1 = lista.find((x) => x.id === 1);
  check("el listado muestra la respuesta del cliente", lista1?.respuesta_cliente === "ACEPTADO" && lista1?.respuesta_comentario === "Dale, avancen" && lista1?.respondido_at);
  check("el listado no expone el token del link", lista.every((x) => !("token_publico" in x)));
  check("el listado solo trae presupuestos del taller", lista.every((x) => x.taller_id === 1) && lista.length === 5);

  console.log("\n== Regenerar y anular ==");
  r = await call("POST", "/api/presupuestos/1/link-publico/regenerar", { tok: mecanico });
  check("el mecánico no puede regenerar (403)", r.status === 403);
  r = await call("DELETE", "/api/presupuestos/1/link-publico", { tok: mecanico });
  check("el mecánico no puede anular (403)", r.status === 403);
  r = await call("POST", "/api/presupuestos/1/link-publico/regenerar", { tok: admin });
  const t1b = r.json?.data?.token;
  check("el administrador regenera: link nuevo y distinto", r.status === 200 && t1b && t1b !== t1);
  check("el link viejo deja de funcionar (404)", (await ver(t1)).status === 404);
  check("el link nuevo funciona", (await ver(t1b)).status === 200);
  r = await call("DELETE", "/api/presupuestos/1/link-publico", { tok: admin });
  check("el administrador anula (200) y deja de funcionar", r.status === 200 && (await ver(t1b)).status === 404);
  check("no se puede regenerar el de otro taller (404)", (await call("POST", "/api/presupuestos/6/link-publico/regenerar", { tok: admin })).status === 404);

  console.log("\n== Historial de movimientos ==");
  const resp = eventos.filter((e) => e.accion === "RESPUESTA_CLIENTE");
  check("cada respuesta del cliente queda registrada", resp.length === 3 && resp.every((e) => e.taller_id === 1 && e.entidad === "presupuesto" && e.rol === "CLIENTE"), resp.length);
  check("sin teléfono ni datos personales en el registro", !/3435123456|Juan/.test(JSON.stringify(resp)));
  check("también se registran generar, regenerar y anular el link", ["GENERAR_LINK_PUBLICO", "REGENERAR_LINK_PUBLICO", "REVOCAR_LINK_PUBLICO"].every((a) => eventos.some((e) => e.accion === a && e.entidad === "presupuesto")));

  server.close();
  assert.equal(fails, 0, `Fallaron ${fails} verificaciones: ${fallidas.join(" | ")}`);
}

test("Presupuestos online: link único, el cliente ve y responde", { timeout: 60000 }, async () => {
  await main();
});
