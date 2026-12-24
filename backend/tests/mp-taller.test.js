// Cobro de órdenes con el Mercado Pago del taller: conexión, link, acreditación única y aislamiento.
const path = require("path");
const crypto = require("crypto");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
process.env.FRONTEND_URL = "https://front.test";
process.env.PUBLIC_API_URL = "https://api.test";
process.env.MP_WEBHOOK_SECRET = "s";
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let CUENTAS, COBROS, PAGOS, SALDO, MP, llamadas;
const reset = () => {
  process.env.MP_CLIENT_ID = "123"; process.env.MP_CLIENT_SECRET = "sec";
  CUENTAS = {}; COBROS = []; PAGOS = []; SALDO = 15000; MP = { pagos: [], renovar: true }; llamadas = [];
};
const query = async (sql, p = []) => {
  if (/INSERT INTO taller_mercadopago/.test(sql)) { CUENTAS[p[0]] = { taller_id: p[0], acceso: p[2], renovacion: p[3], vence: `${p[4].replace(" ", "T")}Z` }; return [{}]; }
  if (/DELETE FROM taller_mercadopago/.test(sql)) { delete CUENTAS[p[0]]; return [{}]; }
  if (/FROM taller_mercadopago/.test(sql)) return [[CUENTAS[p[0]]].filter(Boolean)];
  if (/FROM ordenes_trabajo o WHERE/.test(sql)) return [p[0] === 10 && p[1] === 4 ? [{ id: 10, saldo: SALDO - PAGOS.reduce((a, x) => a + x.monto, 0) }] : []];
  if (/INSERT INTO cobros_mp/.test(sql)) { COBROS.push({ referencia: p[0], taller_id: p[1], orden_id: p[2], monto: p[3], preferencia: p[4], url: p[5], estado: "PENDIENTE" }); return [{}]; }
  if (/UPDATE cobros_mp SET estado = '(\w+)'/.test(sql)) { COBROS.find((c) => c.referencia === p[0]).estado = sql.match(/estado = '(\w+)'/)[1]; return [{}]; }
  if (/FROM cobros_mp WHERE referencia/.test(sql)) return [COBROS.filter((c) => c.referencia === p[0])];
  if (/FROM cobros_mp WHERE taller_id/.test(sql)) return [COBROS.filter((c) => c.taller_id === p[0] && c.orden_id === p[1] && c.estado === "PENDIENTE").slice(-1)];
  if (/SELECT id FROM pagos/.test(sql)) return [PAGOS.filter((x) => x.orden_id === p[1] && x.notas === p[2])];
  if (/INSERT INTO pagos/.test(sql)) { PAGOS.push({ taller_id: p[0], orden_id: p[1], monto: p[2], notas: p[3] }); return [{}]; }
  if (/FROM talleres/.test(sql)) return [[{ nombre: "Mecánica Fischer", slug: "fischer" }]];
  return [[]];
};
const conn = { query, beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release() {} };
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { query, execute: query, getConnection: async () => conn } };

const fetchReal = globalThis.fetch;
globalThis.fetch = async (url, o = {}) => {
  const u = String(url);
  if (u.startsWith("http://127.0.0.1")) return fetchReal(url, o);
  const body = o.body ? JSON.parse(o.body) : null;
  llamadas.push({ u, metodo: o.method || "GET", body, auth: o.headers?.Authorization });
  const ok = (j) => ({ ok: true, json: async () => j });
  if (u.endsWith("/oauth/token")) return MP.renovar ? ok({ access_token: `AT-${body.grant_type}`, refresh_token: "RT", user_id: 77, expires_in: 15552000 }) : { ok: false, status: 400, json: async () => ({ message: "invalid_grant" }) };
  if (u.endsWith("/checkout/preferences")) return ok({ id: `pref${llamadas.length}`, init_point: `https://mp.test/${body.external_reference}` });
  if (/\/checkout\/preferences\//.test(u)) return ok({});
  if (/payments\/search/.test(u)) return ok({ results: MP.pagos.filter((x) => u.includes(x.external_reference)) });
  const m = u.match(/\/v1\/payments\/(\d+)/);
  if (m) return ok(MP.pagos.find((x) => String(x.id) === m[1]) || {});
  throw new Error(`URL inesperada ${u}`);
};
const app = require(path.join(BACKEND, "src/app"));
const servicio = require(path.join(BACKEND, "src/services/mp-taller.service"));

let n = 0;
async function call(method, url, { rol = "ADMIN", tallerId = 4, headers = {}, token } = {}) {
  const t = token || jwt.sign({ userId: 7, tallerId, rol, nombre: "G" }, process.env.JWT_SECRET, { expiresIn: "1h" });
  const server = app.listen(0);
  try {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api${url}`, { method, redirect: "manual", headers: { Authorization: `Bearer ${t}`, "X-Forwarded-For": `172.70.0.${++n}`, ...headers } });
    const texto = await r.text();
    await new Promise((ok) => setTimeout(ok, 30));
    return { status: r.status, location: r.headers.get("location"), body: texto.startsWith("{") ? JSON.parse(texto) : {} };
  } finally { server.close(); }
}
const conectar = async () => {
  const url = new URL((await call("POST", "/gestion/mercadopago/conectar")).body.data.url);
  return { url, vuelta: await call("GET", `/webhooks/mercadopago/conexion?code=C1&state=${encodeURIComponent(url.searchParams.get("state"))}`) };
};
const aviso = (cobro, id) => {
  const v1 = crypto.createHmac("sha256", "s").update(`id:${id};request-id:r;ts:1;`).digest("hex");
  return call("POST", `/webhooks/mercadopago?cobro=${cobro}&type=payment&data.id=${id}`, { headers: { "x-signature": `ts=1,v1=${v1}`, "x-request-id": "r" } });
};

test("conectar: autoriza en Mercado Pago y guarda el acceso cifrado", async () => {
  reset();
  assert.equal((await call("POST", "/gestion/mercadopago/conectar", { rol: "MECANICO" })).status, 403);
  const { url, vuelta } = await conectar();
  assert.equal(url.host, "auth.mercadopago.com.ar");
  assert.equal(url.searchParams.get("redirect_uri"), "https://api.test/api/webhooks/mercadopago/conexion");
  assert.equal(vuelta.location, "https://front.test/admin/mi-taller?mp=ok#mercadopago");
  assert.ok(CUENTAS[4]); assert.ok(!JSON.stringify(CUENTAS).includes("AT-"), "nada legible en la base");
  assert.equal(servicio.descifrar(CUENTAS[4].acceso), "AT-authorization_code");
  assert.equal((await call("GET", "/ordenes/10/cobro-mp", { token: url.searchParams.get("state") })).status, 401, "el state no sirve como sesión");

  reset();
  const falso = jwt.sign({ tallerId: 4 }, process.env.JWT_SECRET);
  assert.match((await call("GET", `/webhooks/mercadopago/conexion?code=C&state=${falso}`)).location, /mp=error/);
  assert.match((await call("GET", "/webhooks/mercadopago/conexion?error=access_denied")).location, /mp=error/);
  assert.deepEqual(CUENTAS, {});
  delete process.env.MP_CLIENT_ID;
  assert.deepEqual((await call("GET", "/gestion/mercadopago")).body.data, { disponible: false, conectado: false });
  assert.equal((await call("POST", "/gestion/mercadopago/conectar")).status, 503);
});

test("link por el saldo, con la cuenta del taller, sin duplicar links", async () => {
  reset();
  assert.equal((await call("POST", "/ordenes/10/cobro-mp")).status, 409, "sin conectar");
  await conectar();
  const r = await call("POST", "/ordenes/10/cobro-mp");
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.data.monto, 15000);
  const pref = llamadas.find((l) => l.u.endsWith("/checkout/preferences"));
  assert.equal(pref.auth, "Bearer AT-authorization_code");
  assert.equal(pref.body.items[0].unit_price, 15000); assert.equal(pref.body.expires, true); assert.equal(pref.body.statement_descriptor, "Mecanica Fisc");
  assert.equal((await call("POST", "/ordenes/10/cobro-mp")).body.data.url, r.body.data.url); assert.equal(COBROS.length, 1);
  SALDO = 9000;
  assert.equal((await call("POST", "/ordenes/10/cobro-mp")).body.data.monto, 9000);
  assert.deepEqual(COBROS.map((c) => c.estado), ["VENCIDO", "PENDIENTE"]);
  assert.ok(llamadas.some((l) => l.metodo === "PUT" && l.body.expires), "el link viejo se vence en Mercado Pago");
  assert.equal((await call("POST", "/ordenes/10/cobro-mp", { rol: "MECANICO" })).status, 403);
  assert.equal((await call("POST", "/ordenes/11/cobro-mp")).status, 404);
  SALDO = 0;
  assert.equal((await call("POST", "/ordenes/10/cobro-mp")).status, 400);
});

test("el pago se anota una sola vez, llegue por aviso o al abrir la orden", async () => {
  reset(); await conectar(); await call("POST", "/ordenes/10/cobro-mp");
  const ref = COBROS[0].referencia;
  const pago = { id: 900, status: "approved", currency_id: "ARS", transaction_amount: 15000, external_reference: ref };
  MP.pagos = [{ ...pago, id: 901, status: "rejected" }, { ...pago, id: 902, external_reference: "orden-9-9-otra" }];
  await aviso(ref, 901); await aviso(ref, 902); await aviso("inventada", 902);
  assert.equal(PAGOS.length, 0, "rechazado, de otra referencia o desconocido: nada");
  MP.pagos = [pago];
  await aviso(ref, 900); await aviso(ref, 900);
  assert.deepEqual(PAGOS, [{ taller_id: 4, orden_id: 10, monto: 15000, notas: "MP #900" }]);
  assert.equal((await call("GET", "/ordenes/10/cobro-mp")).body.data.link, null);

  reset(); await conectar(); await call("POST", "/ordenes/10/cobro-mp");
  assert.ok((await call("GET", "/ordenes/10/cobro-mp")).body.data.link, "sin pagar: sigue el link");
  MP.pagos = [{ ...pago, external_reference: COBROS[0].referencia }];
  assert.equal((await call("GET", "/ordenes/10/cobro-mp")).body.data.acreditado, true);
  await aviso(COBROS[0].referencia, 900);
  assert.equal(PAGOS.length, 1);
});

test("renueva el acceso antes de que venza; si falla usa el actual hasta que venza", async () => {
  reset(); await conectar();
  const en = (dias) => { CUENTAS[4].vence = new Date(Date.now() + dias * 864e5).toISOString(); };
  en(5); await call("POST", "/ordenes/10/cobro-mp");
  assert.equal(llamadas.filter((l) => l.body?.grant_type === "refresh_token").length, 1);
  assert.equal(servicio.descifrar(CUENTAS[4].acceso), "AT-refresh_token");
  MP.renovar = false; en(5); SALDO = 100;
  assert.equal((await call("POST", "/ordenes/10/cobro-mp")).status, 200);
  en(-1); SALDO = 200;
  assert.equal((await call("POST", "/ordenes/10/cobro-mp")).status, 409);
});
