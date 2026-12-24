// "Olvidé mi contraseña", alertas de errores, errores internos sin detalle técnico y salud de los talleres.
const path = require("path");
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

let usuario, correos, caida;
const run = async (sql, p = []) => {
  if (caida && /FROM talleres t/.test(sql)) throw Object.assign(new Error("Access denied for user 'avnadmin'"), { code: "ER_ACCESS_DENIED_ERROR" });
  if (/u\.email = \?/.test(sql)) return [p[0] === usuario.email ? [{ ...usuario, taller_activo: 1 }] : []];
  if (/^SELECT id, taller_id, nombre, rol, password_hash FROM usuarios/.test(sql)) return [p[0] === usuario.id ? [{ ...usuario }] : []];
  if (/^SELECT id, rol, deleted_at FROM usuarios/.test(sql)) return [[{ id: usuario.id, rol: usuario.rol, deleted_at: null }]];
  if (/^UPDATE usuarios SET password_hash = \? WHERE id = \? AND password_hash/.test(sql)) {
    if (p[2] !== usuario.password_hash) return [{ affectedRows: 0 }];
    usuario.password_hash = p[0];
    return [{ affectedRows: 1 }];
  }
  return [[]];
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { query: run, execute: run, getConnection: async () => ({ query: run, release() {} }) } };
const app = require(path.join(BACKEND, "src/app"));
const alertas = require(path.join(BACKEND, "src/services/alertas.service"));
const { calcularSalud } = require(path.join(BACKEND, "src/controllers/superadmin.controller"));

const fetchReal = global.fetch;
let server, base, ip = 0;
before(() => { server = app.listen(0); base = `http://127.0.0.1:${server.address().port}/api`; });
after(() => { global.fetch = fetchReal; server.close(); });
beforeEach(() => {
  alertas._reiniciar();
  correos = [];
  caida = false;
  ip += 1;
  usuario = { id: 100 + ip, taller_id: 4, nombre: "Ana", email: "ana@d.com", rol: "MECANICO", password_hash: bcrypt.hashSync("vieja-clave", 4) };
  Object.assign(process.env, { RESEND_API_KEY: "clave", CORREO_DESDE: "GC <a@b.com>", FRONTEND_URL: "https://gc.test/", ALERTAS_EMAIL: "yo@b.com" });
  global.fetch = async (url, op) => {
    if (!String(url).startsWith("https://api.resend.com")) return fetchReal(url, op);
    correos.push(JSON.parse(op.body));
    return new Response("{}");
  };
});
const esperar = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const call = async (method, url, { body, token } = {}) => {
  const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", "X-Forwarded-For": `10.0.0.${ip}`, ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const olvide = (email = "ana@d.com") => call("POST", "/auth/olvide", { body: { email } });
const restablecer = (token, password = "nueva-clave") => call("POST", "/auth/restablecer", { body: { token, password } });
const pedirToken = async () => {
  await olvide("Ana@d.com");
  await esperar();
  return /https:\/\/gc\.test\/restablecer#(\S+)/.exec(correos.at(-1).text)[1];
};
const sesion = (extra) => jwt.sign({ userId: usuario.id, tallerId: 4, rol: usuario.rol, ...extra }, process.env.JWT_SECRET);

test("olvidé mi contraseña: misma respuesta exista o no el correo, y solo le escribe al que existe", async () => {
  const no = await olvide("nadie@d.com");
  const si = await olvide();
  await esperar();
  assert.equal(no.status, 200);
  assert.deepEqual(no.body, si.body);
  assert.deepEqual(correos.map((c) => c.to), [["ana@d.com"]]);
});

test("el enlace sirve una sola vez, no es una sesión y cierra las sesiones viejas", async () => {
  const token = await pedirToken();
  const vieja = sesion();
  assert.equal((await call("GET", "/auth/me", { token: vieja })).status, 200);
  assert.equal((await call("GET", "/auth/me", { token })).status, 401);
  assert.equal((await restablecer(token, "corta")).status, 400);
  assert.equal((await restablecer(token)).status, 200);
  assert.ok(bcrypt.compareSync("nueva-clave", usuario.password_hash));
  assert.match((await restablecer(token, "tercera-clave")).body.message, /venció o ya se usó/);
  assert.equal((await call("GET", "/auth/me", { token: vieja })).status, 401);
  assert.equal((await call("GET", "/auth/me", { token: sesion({ iat: Math.floor(Date.now() / 1000) + 2 }) })).status, 200, "puede volver a entrar");
});

test("si el administrador le cambia la clave, el usuario puede volver a entrar", async () => {
  const admin = jwt.sign({ userId: 1, tallerId: 4, rol: "ADMIN" }, process.env.JWT_SECRET);
  assert.equal((await call("PATCH", `/gestion/usuarios/${usuario.id}`, { token: admin, body: { password: "otra-clave-1" } })).status, 200);
  assert.equal((await call("GET", "/auth/me", { token: sesion() })).status, 401);
  assert.equal((await call("GET", "/auth/me", { token: sesion({ iat: Math.floor(Date.now() / 1000) + 2 }) })).status, 200);
});

test("rechaza enlaces inventados o una sesión normal; sin correo configurado lo dice; hay límite", async () => {
  const token = await pedirToken();
  const [cab, , firma] = token.split(".");
  const otro = Buffer.from(JSON.stringify({ userId: usuario.id, exp: 9999999999 })).toString("base64url");
  for (const t of ["basura", `${cab}.${otro}.${firma}`, sesion()]) assert.equal((await restablecer(t)).status, 400);
  delete process.env.RESEND_API_KEY;
  assert.match((await olvide()).body.message, /desde Usuarios/);
  await olvide();
  assert.equal((await olvide()).status, 429);
});

test("una falla interna no muestra el detalle, y avisa por correo una vez por hora", async () => {
  caida = true;
  const token = jwt.sign({ userId: 1, tallerId: 1, rol: "SUPERADMIN" }, process.env.JWT_SECRET);
  const r = await call("GET", "/superadmin/talleres?dato=privado", { token });
  assert.equal(r.status, 500);
  assert.doesNotMatch(r.body.message, /avnadmin/);
  await call("GET", "/superadmin/talleres", { token });
  await esperar();
  assert.equal(correos.length, 1);
  assert.deepEqual(correos[0].to, ["yo@b.com"]);
  assert.doesNotMatch(correos[0].text, /privado/);
  await call("GET", "/auth/me"); // un error esperado (401) no avisa
  assert.equal(correos.length, 1);
});

test("salud del taller según su última orden", () => {
  const s = (activo, dias_sin_ordenes, antiguedad_dias = 90) => calcularSalud({ activo, dias_sin_ordenes, antiguedad_dias });
  assert.deepEqual(
    [s(0, 1), s(1, null, 14), s(1, null, 15), s(1, 0), s(1, 7), s(1, 8), s(1, 21), s(1, 22)],
    ["pausado", "nuevo", "en_riesgo", "activo", "activo", "en_riesgo", "en_riesgo", "inactivo"],
  );
});
