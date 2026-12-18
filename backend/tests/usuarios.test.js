// Usuarios del taller: alta (ya existía), cambios, reglas de seguridad y baja inmediata de sesión.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let U, UPD;
const reset = () => {
  U = [
    { id: 7, taller_id: 4, nombre: "Gonza", email: "g@x.com", rol: "ADMIN", deleted_at: null },
    { id: 8, taller_id: 4, nombre: "Jere", email: "j@x.com", rol: "MECANICO", deleted_at: null },
    { id: 9, taller_id: 9, nombre: "Ajeno", email: "a@x.com", rol: "MECANICO", deleted_at: null },
    { id: 1, taller_id: 4, nombre: "Super", email: "s@x.com", rol: "SUPERADMIN", deleted_at: null },
  ];
  UPD = [];
};
reset();
const run = async (sql, p = []) => {
  if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
  if (/^\s*SELECT id, nombre, email, rol, deleted_at FROM usuarios WHERE taller_id/.test(sql)) return [U.filter((u) => u.taller_id === p[0] && u.rol !== "SUPERADMIN")];
  if (/^\s*SELECT id, rol, deleted_at FROM usuarios WHERE id/.test(sql)) return [U.filter((u) => u.id === p[0] && u.taller_id === p[1] && u.rol !== "SUPERADMIN")];
  if (/COUNT\(\*\) AS n FROM usuarios/.test(sql)) return [[{ n: U.filter((u) => u.taller_id === p[0] && u.rol === "ADMIN" && !u.deleted_at && u.id !== p[1]).length }]];
  if (/^\s*UPDATE usuarios SET/.test(sql)) { UPD.push({ sql, p }); const u = U.find((x) => x.id === p[p.length - 2]); if (u && /deleted_at = NOW\(\)/.test(sql)) u.deleted_at = "x"; if (u && /deleted_at = NULL/.test(sql)) u.deleted_at = null; return [{ affectedRows: 1 }]; }
  return [[]];
};
const pool = { query: run, execute: async () => [[]], getConnection: async () => ({ query: run, release() {} }) };
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: pool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (rol, userId = 7) => jwt.sign({ userId, tallerId: 4, rol, nombre: "D" }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("usuarios", async () => {
  reset();
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/gestion`;
  let n = 0;
  const call = async (method, url, body, rol = "ADMIN", userId = 7) => {
    const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok(rol, userId)}`, "X-Forwarded-For": `172.33.0.${++n}` }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 25));
    return { status: r.status, body: j };
  };
  try {
    assert.equal((await call("GET", "/usuarios", null, "MECANICO", 8)).status, 403);
    let r = await call("GET", "/usuarios");
    assert.deepEqual(r.body.data.map((u) => u.nombre), ["Gonza", "Jere"], "solo su taller, sin superadmin");
    assert.equal(r.body.data[0].soy_yo, true);
    assert.equal((await call("PATCH", "/usuarios/9", { nombre: "X" })).status, 404, "otro taller");
    assert.equal((await call("PATCH", "/usuarios/1", { nombre: "X" })).status, 404, "superadmin intocable");
    assert.equal((await call("PATCH", "/usuarios/8", {})).status, 400);
    assert.equal((await call("PATCH", "/usuarios/8", { password: "corta" })).status, 400);
    assert.equal((await call("PATCH", "/usuarios/8", { rol: "DIOS" })).status, 400);
    assert.equal((await call("PATCH", "/usuarios/7", { activo: false })).status, 400, "no se desactiva a sí mismo");
    assert.equal((await call("PATCH", "/usuarios/7", { rol: "MECANICO" })).status, 400, "no se baja el rol");

    // cambiar clave y baja: la sesión del mecánico deja de valer enseguida
    assert.equal((await call("GET", "/avisos", null, "MECANICO", 8)).status, 200);
    r = await call("PATCH", "/usuarios/8", { password: "nueva-clave-123", activo: false });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(!JSON.stringify(UPD.at(-1)).includes("nueva-clave-123"), "la clave no se guarda en texto");
    assert.equal((await call("GET", "/avisos", null, "MECANICO", 8)).status, 401, "sesión revocada");
    assert.equal((await call("PATCH", "/usuarios/8", { activo: true })).status, 200);
    assert.equal((await call("GET", "/avisos", null, "MECANICO", 8)).status, 200, "reactivado puede volver");

    // último administrador: nadie puede dejar al taller sin uno activo
    U.push({ id: 20, taller_id: 4, nombre: "Otro", email: "o@x.com", rol: "ADMIN", deleted_at: null });
    assert.equal((await call("PATCH", "/usuarios/20", { activo: false })).status, 200, "hay otro admin: se puede");
    assert.equal((await call("PATCH", "/usuarios/7", { rol: "MECANICO" }, "SUPERADMIN", 1)).status, 400, "Gonza queda como único admin");
    assert.equal((await call("PATCH", "/usuarios/7", { activo: false }, "SUPERADMIN", 1)).status, 400);
  } finally { server.close(); }
});
