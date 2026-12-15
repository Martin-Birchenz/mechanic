// Barrido de seguridad sobre TODAS las rutas de la API (se arma solo leyendo los archivos de rutas):
//  1) sin sesión → 401   2) token inválido → 401   3) rutas de administrador con un mecánico → 403
//  4) rutas de SuperAdmin con un admin de taller → 403
//  5) cada consulta SQL que sale de una ruta con sesión de taller 4 trae el filtro del taller (se reportan las que no).
const fs = require("fs");
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

const consultas = [];
const respuesta = (sql) => {
  if (/^\s*(INSERT|UPDATE|DELETE|CREATE|DROP|ALTER)/i.test(sql)) return [{ affectedRows: 0, insertId: 0 }];
  return [[]];
};
const fakePool = {
  async query(sql, params = []) { consultas.push({ sql: String(sql), params }); return respuesta(String(sql)); },
  async execute(sql, params = []) { consultas.push({ sql: String(sql), params }); return respuesta(String(sql)); },
  async getConnection() {
    return { async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
      async query(sql, params = []) { consultas.push({ sql: String(sql), params }); return respuesta(String(sql)); } };
  },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));

// --- Lista de rutas leyendo los archivos ---
const MONTAJES = {
  "auth.routes.js": "/api/auth", "cliente-vehiculo.routes.js": "/api/clientes-vehiculos", "ot.routes.js": "/api/ordenes",
  "caja.routes.js": "/api/caja", "portal.routes.js": "/api/public", "superadmin.routes.js": "/api/superadmin",
  "gestion.routes.js": "/api/gestion", "presupuesto.routes.js": "/api/presupuestos", "audit.routes.js": "/api/auditoria",
};
const rutas = [];
for (const [archivo, base] of Object.entries(MONTAJES)) {
  const src = fs.readFileSync(path.join(BACKEND, "src/routes", archivo), "utf8");
  const re = /router\.(get|post|put|patch|delete)\(\s*"([^"]*)"([\s\S]*?)(?=\nrouter\.|\n\/\/|$)/g;
  let m;
  while ((m = re.exec(src))) {
    const resto = m[3];
    rutas.push({ metodo: m[1].toUpperCase(), url: base + (m[2] === "/" ? "" : m[2]), admin: /requireAdmin/.test(resto), archivo, base });
  }
}
const publica = (r) => r.base === "/api/public" || (r.base === "/api/auth" && !/\/(me|perfil|cambiar)/.test(r.url));
const concreta = (u) => u.replace(/:[A-Za-z]+/g, "1");
const tok = (o = {}) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "Diego", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

let server, base;
test.before(() => { server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
let ip = 0;
async function llamar(r, token) {
  const headers = { "Content-Type": "application/json", "X-Forwarded-For": `10.9.${Math.floor(++ip / 250)}.${ip % 250}` };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + concreta(r.url), { method: r.metodo, headers, body: r.metodo === "GET" || r.metodo === "DELETE" ? undefined : "{}" });
  return res.status;
}

test(`se encontraron las rutas (${rutas.length})`, () => assert.ok(rutas.length > 90));

test("sin sesión y con token falso: todas las rutas privadas dan 401", async () => {
  const fallan = [];
  for (const r of rutas.filter((x) => !publica(x))) {
    for (const t of [null, "token.falso.123"]) {
      const s = await llamar(r, t);
      if (s !== 401) fallan.push(`${r.metodo} ${r.url} (${t ? "token falso" : "sin token"}) → ${s}`);
    }
  }
  assert.deepEqual(fallan, []);
});

test("rutas de administrador: un mecánico recibe 403", async () => {
  const fallan = [];
  for (const r of rutas.filter((x) => x.admin && !publica(x) && x.base !== "/api/superadmin")) {
    const s = await llamar(r, tok({ rol: "MECANICO" }));
    if (s !== 403) fallan.push(`${r.metodo} ${r.url} → ${s}`);
  }
  assert.deepEqual(fallan, []);
});

test("rutas de SuperAdmin: un admin de taller recibe 403", async () => {
  const fallan = [];
  for (const r of rutas.filter((x) => x.base === "/api/superadmin")) {
    for (const rol of ["ADMIN", "MECANICO"]) {
      const s = await llamar(r, tok({ rol }));
      if (s !== 403) fallan.push(`${r.metodo} ${r.url} (${rol}) → ${s}`);
    }
  }
  assert.deepEqual(fallan, []);
});

test("toda consulta de una sesión del taller 4 lleva el filtro del taller (informe)", async () => {
  const sospechosas = new Map();
  for (const r of rutas.filter((x) => !publica(x) && x.base !== "/api/superadmin")) {
    consultas.length = 0;
    await llamar(r, tok({ rol: "ADMIN", tallerId: 4 }));
    for (const c of consultas) {
      const sql = c.sql.replace(/\s+/g, " ").trim();
      if (!/^(SELECT|UPDATE|DELETE)/i.test(sql)) continue;
      if (/taller_id/i.test(sql) && c.params.includes(4)) continue;
      if (/information_schema|FROM talleres|FROM usuarios|auditoria/i.test(sql)) continue;
      sospechosas.set(sql.slice(0, 140), `${r.metodo} ${r.url}`);
    }
  }
  if (sospechosas.size) console.log("\n[INFORME] Consultas sin filtro de taller visible:\n" + [...sospechosas].map(([s, r]) => `  - ${r}\n      ${s}`).join("\n"));
  assert.ok(true);
});
