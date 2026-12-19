// Eliminar un taller: pide el nombre exacto, protege al superadmin y borra todo lo del taller.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let log = [];
let adminsSuper = 0;
const conn = {
  async beginTransaction() { log.push("BEGIN"); }, async commit() { log.push("COMMIT"); }, async rollback() { log.push("ROLLBACK"); }, release() {},
  async query(sql, params = []) {
    sql = sql.replace(/\s+/g, " ").trim();
    log.push(sql);
    if (/^SELECT id, nombre FROM talleres/.test(sql)) return [params[0] === 7 ? [{ id: 7, nombre: "Taller Viejo" }] : []];
    if (/rol = 'SUPERADMIN'/.test(sql)) return [[{ n: adminsSuper }]];
    if (/information_schema/.test(sql)) return [[{ t: "clientes" }, { t: "ordenes_trabajo" }, { t: "usuarios" }]];
    if (/^DELETE FROM `/.test(sql)) return [{ affectedRows: 3 }];
    return [{}];
  },
};
const fakePool = { async getConnection() { return conn; }, async execute() { return [[]]; }, async query(sql) { if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }]; return [[]]; } };
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 1, tallerId: 1, rol: "SUPERADMIN", nombre: "Mb", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("eliminar taller", async () => {
  const server = app.listen(0);
  let n = 0;
  const call = async (id, body, token = tok()) => {
    log = [];
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/superadmin/talleres/${id}`, { method: "DELETE", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.34.0.${++n}` }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  try {
    let r = await call(7, { confirmar: "otro nombre" });
    assert.equal(r.status, 400); assert.ok(!log.some((s) => /^DELETE/.test(s)), "sin nombre exacto no borra nada");

    adminsSuper = 1;
    r = await call(7, { confirmar: "Taller Viejo" });
    assert.equal(r.status, 409, "no borra un taller con superadmin");
    adminsSuper = 0;

    r = await call(1, { confirmar: "x" });
    assert.equal(r.status, 404);

    r = await call(7, { confirmar: "Taller Viejo" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(log.includes("COMMIT"));
    const borr = log.filter((s) => /^DELETE FROM/.test(s));
    assert.ok(borr.some((s) => /DELETE FROM `clientes` WHERE taller_id/.test(s)) && borr.some((s) => /DELETE FROM `usuarios`/.test(s)));
    assert.ok(!borr.some((s) => /auditoria/.test(s)), "la auditoría se conserva");
    assert.ok(log.some((s) => /TABLE_NAME <> .auditoria./.test(s)), "la consulta excluye la auditoría");
    assert.ok(borr.at(-1).startsWith("DELETE FROM talleres WHERE id"), "el taller se borra al final");
    assert.ok(log.includes("SET FOREIGN_KEY_CHECKS = 1"), "las claves foráneas se reactivan");

    r = await call(7, { confirmar: "Taller Viejo" }, tok({ rol: "ADMIN" }));
    assert.equal(r.status, 403);
  } finally { server.close(); }
});
