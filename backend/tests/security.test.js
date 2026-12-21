// Prueba de integración de los cambios de seguridad, con la base de datos simulada.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";

const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));
const bcrypt = require(path.join(BACKEND, "node_modules/bcryptjs"));

const passwordHash = bcrypt.hashSync("password123", 4);

// --- Base de datos simulada ---
const fakePool = {
  async query(sql, params = []) {
    if (/FROM talleres WHERE id = \? AND deleted_at/.test(sql)) {
      return [params[0] === 999 ? [] : [{ id: params[0] }]];
    }
    if (/SELECT \* FROM talleres WHERE id/.test(sql)) {
      return [
        [
          {
            id: 1,
            nombre: "Taller Uno",
            cuit: "20123456789",
            arca_cert_pem: "CERTIFICADO-SECRETO",
            arca_key_pem: "CLAVE-PRIVADA-SECRETA",
          },
        ],
      ];
    }
    return [[]];
  },
  async execute(sql, params = []) {
    if (/FROM usuarios u/.test(sql) && /u\.email = \?/.test(sql)) {
      if (params[0] === "ok@x.com") {
        return [
          [
            {
              id: 5,
              taller_id: 1,
              nombre: "Ok",
              email: "ok@x.com",
              password_hash: passwordHash,
              rol: "ADMIN",
              taller_nombre: "Taller Uno",
              taller_activo: 1,
            },
          ],
        ];
      }
      return [[]];
    }
    if (/INSERT INTO usuarios/.test(sql)) return [{ insertId: 77 }];
    return [[]];
  },
  async getConnection() {
    return { release() {}, query: async () => [[]] };
  },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: fakePool,
};

const app = require(path.join(BACKEND, "src/app"));

const token = (payload, opts = {}) =>
  jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "1h", ...opts });
const T = {
  admin1: token({ userId: 1, tallerId: 1, rol: "ADMIN" }),
  mec1: token({ userId: 2, tallerId: 1, rol: "MECANICO" }),
  super: token({ userId: 3, tallerId: 1, rol: "SUPERADMIN" }),
};

let fails = 0;
const fallidas = [];
const check = (name, cond, extra = "") => {
  if (!cond) { fails += 1; fallidas.push(name); }
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  -> " + extra : ""}`);
};

async function main() {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, { tok, body, ip } = {}) => {
    const headers = { "Content-Type": "application/json" };
    if (tok) headers.Authorization = `Bearer ${tok}`;
    if (ip) headers["X-Forwarded-For"] = ip;
    const res = await fetch(base + url, {
      method,
      headers,
      body: body && !["GET", "HEAD"].includes(method) ? JSON.stringify(body) : undefined,
    });
    let json = {};
    try {
      json = await res.json();
    } catch {}
    return { status: res.status, json, headers: res.headers };
  };

  const nuevo = (extra = {}) => ({
    nombre: "Pepe",
    email: "pepe@x.com",
    password: "clave12345",
    rol: "MECANICO",
    ...extra,
  });

  console.log("\n== /api/auth/register ==");
  let r = await call("POST", "/api/auth/register", { body: nuevo({ taller_id: 1, rol: "ADMIN" }) });
  check("sin token -> 401", r.status === 401, r.status);
  r = await call("POST", "/api/auth/register", { tok: T.mec1, body: nuevo() });
  check("MECANICO -> 403", r.status === 403, r.status);
  r = await call("POST", "/api/auth/register", { tok: T.admin1, body: nuevo({ taller_id: 2 }) });
  check("ADMIN apuntando a otro taller -> 403", r.status === 403, r.status);
  r = await call("POST", "/api/auth/register", { tok: T.admin1, body: nuevo() });
  check("ADMIN en su taller (sin taller_id) -> 201", r.status === 201 && r.json.data.taller_id === 1, `${r.status} taller=${r.json?.data?.taller_id}`);
  r = await call("POST", "/api/auth/register", { tok: T.admin1, body: nuevo({ rol: "SUPERADMIN" }) });
  check("no se puede crear SUPERADMIN por el endpoint -> 400", r.status === 400, r.status);
  r = await call("POST", "/api/auth/register", { tok: T.admin1, body: nuevo({ password: "corta" }) });
  check("contraseña < 8 -> 400", r.status === 400, r.status);
  r = await call("POST", "/api/auth/register", { tok: T.super, body: nuevo({ taller_id: 2 }) });
  check("SUPERADMIN en otro taller -> 201", r.status === 201 && r.json.data.taller_id === 2, `${r.status} taller=${r.json?.data?.taller_id}`);
  r = await call("POST", "/api/auth/register", { tok: T.super, body: nuevo({ taller_id: 999 }) });
  check("taller inexistente -> 404", r.status === 404, r.status);

  console.log("\n== Tokens manipulados ==");
  const none = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url") + "." +
    Buffer.from(JSON.stringify({ userId: 1, tallerId: 1, rol: "SUPERADMIN" })).toString("base64url") + ".";
  r = await call("GET", "/api/caja/pendientes", { tok: none });
  check("token alg=none -> 401", r.status === 401, r.status);
  const hs512 = token({ userId: 1, tallerId: 1, rol: "ADMIN" }, { algorithm: "HS512" });
  r = await call("GET", "/api/caja/pendientes", { tok: hs512 });
  check("token HS512 (algoritmo no permitido) -> 401", r.status === 401, r.status);
  const falso = jwt.sign({ userId: 1, tallerId: 1, rol: "SUPERADMIN" }, "default_jwt_secret_dev");
  r = await call("GET", "/api/superadmin/talleres", { tok: falso });
  check("token firmado con el secreto viejo por defecto -> 401", r.status === 401, r.status);

  console.log("\n== Permisos por rol ==");
  const soloAdmin = [
    ["GET", "/api/caja/diario"],
    ["GET", "/api/caja/pendientes"],
    ["GET", "/api/gestion/egresos"],
    ["POST", "/api/gestion/egresos"],
    ["GET", "/api/gestion/metricas"],
    ["GET", "/api/gestion/compras"],
    ["GET", "/api/gestion/proveedores"],
    ["GET", "/api/gestion/ventas-mostrador"],
    ["GET", "/api/gestion/pagos"],
    ["PUT", "/api/gestion/mi-taller"],
    ["DELETE", "/api/gestion/stock/1"],
    ["POST", "/api/ordenes/1/pagos"],
    ["POST", "/api/ordenes/1/facturar-arca"],
  ];
  for (const [m, u] of soloAdmin) {
    const rm = await call(m, u, { tok: T.mec1, body: {} });
    const ra = await call(m, u, { tok: T.admin1, body: {} });
    check(`${m} ${u}: MECANICO 403 / ADMIN pasa el filtro`, rm.status === 403 && ra.status !== 403 && ra.status !== 401, `mec=${rm.status} admin=${ra.status}`);
  }
  const abiertas = [
    ["GET", "/api/gestion/stock"],
    ["GET", "/api/gestion/mi-taller"],
    ["GET", "/api/gestion/recordatorios"],
    ["GET", "/api/gestion/vehiculos-lista"],
    ["GET", "/api/ordenes"],
    ["GET", "/api/presupuestos"],
  ];
  for (const [m, u] of abiertas) {
    const rm = await call(m, u, { tok: T.mec1 });
    check(`${m} ${u}: MECANICO sigue teniendo acceso`, rm.status === 200, rm.status);
  }
  r = await call("GET", "/api/superadmin/talleres", { tok: T.admin1 });
  check("ADMIN en /superadmin -> 403", r.status === 403, r.status);

  console.log("\n== mi-taller no filtra la clave de ARCA ==");
  r = await call("GET", "/api/gestion/mi-taller", { tok: T.mec1 });
  const texto = JSON.stringify(r.json);
  check("no aparece arca_key_pem / arca_cert_pem", !/arca_key_pem|arca_cert_pem|CLAVE-PRIVADA|CERTIFICADO-SECRETO/.test(texto));
  check("indica arca_configurado=true", r.json?.data?.arca_configurado === true);

  console.log("\n== Cabeceras de seguridad (helmet) ==");
  r = await call("GET", "/api/health");
  check("X-Content-Type-Options: nosniff", r.headers.get("x-content-type-options") === "nosniff");
  check("sin X-Powered-By", !r.headers.get("x-powered-by"));
  check("Strict-Transport-Security presente", !!r.headers.get("strict-transport-security"));

  console.log("\n== Rate limiting del login ==");
  const bad = { email: "nadie@x.com", password: "mal" };
  const codes = [];
  for (let i = 0; i < 7; i += 1) {
    const x = await call("POST", "/api/auth/login", { body: bad, ip: "10.0.0.1" });
    codes.push(x.status);
  }
  check("5 fallos = 401 y desde el 6º 429 (misma cuenta, misma IP)", codes.slice(0, 5).every((c) => c === 401) && codes[5] === 429 && codes[6] === 429, codes.join(","));
  r = await call("POST", "/api/auth/login", { body: bad, ip: "10.0.0.2" });
  check("la misma cuenta desde otra IP no queda bloqueada", r.status === 401, r.status);
  r = await call("POST", "/api/auth/login", { body: { email: "otra@x.com", password: "mal" }, ip: "10.0.0.1" });
  check("otra cuenta desde la IP bloqueada todavía responde 401", r.status === 401, r.status);
  const okCodes = [];
  for (let i = 0; i < 8; i += 1) {
    const x = await call("POST", "/api/auth/login", { body: { email: "ok@x.com", password: "password123" }, ip: "10.0.0.9" });
    okCodes.push(x.status);
  }
  check("logins exitosos repetidos nunca se bloquean", okCodes.every((c) => c === 200), okCodes.join(","));
  const mix = [];
  for (let i = 0; i < 4; i += 1) mix.push((await call("POST", "/api/auth/login", { body: { email: "ok@x.com", password: "mal" }, ip: "10.0.0.7" })).status);
  mix.push((await call("POST", "/api/auth/login", { body: { email: "ok@x.com", password: "password123" }, ip: "10.0.0.7" })).status);
  check("4 fallos y luego acierto: entra (200)", mix[4] === 200, mix.join(","));

  console.log("\n== Rate limiting del portal público ==");
  const pub = [];
  for (let i = 0; i < 45; i += 1) pub.push((await call("GET", "/api/public/mi-taller/patente/AB123CD", { ip: "10.1.1.1" })).status);
  const idx = pub.findIndex((c) => c === 429);
  // Estas consultas son todas de patentes sin resultado: el límite de "no encontradas" (12 por IP)
  // corta antes que el general de 40 por minuto.
  check("el portal público corta con 429 al recorrer patentes sin resultado", idx === 12, `primer 429 en la consulta ${idx + 1}`);
  r = await call("GET", "/api/public/mi-taller/patente/AB123CD", { ip: "10.1.1.2" });
  check("otra IP no se ve afectada", r.status !== 429, r.status);

  server.close();
  assert.equal(fails, 0, `Fallaron ${fails} verificaciones: ${fallidas.join(" | ")}`);
}

test("Seguridad: login, roles, rate limiting y datos del taller", { timeout: 60000 }, async () => {
  await main();
});
