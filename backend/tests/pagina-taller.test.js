// El superadmin elige la página pública de cada taller.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

const filas = new Map();
const fakePool = {
  async getConnection() { throw new Error("no se usa"); },
  async execute(sql) {
    if (/FROM talleres/.test(sql)) return [[{ id: 5, nombre: "Taller", telefono: "1", direccion: "d", slug: "taller-x", horarios: "h", logo_url: null, descripcion_servicios: null }]];
    return [[]];
  },
  async query(sql, params = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/^CREATE TABLE IF NOT EXISTS taller_pagina/.test(sql)) return [{}];
    if (/SELECT id FROM talleres WHERE id/.test(sql)) return [params[0] === 5 ? [{ id: 5 }] : []];
    if (/SELECT taller_id, pagina FROM taller_pagina/.test(sql)) return [[...filas].map(([taller_id, pagina]) => ({ taller_id, pagina }))];
    if (/^INSERT INTO taller_pagina/.test(sql)) { filas.set(params[0], params[1]); return [{}]; }
    if (/^DELETE FROM taller_pagina/.test(sql)) { filas.delete(params[0]); return [{}]; }
    if (/FROM taller_novedades/.test(sql)) return [[]];
    if (/FROM talleres t/.test(sql)) return [[{ id: 5, nombre: "Taller", slug: "taller-x", tiene_portal_publico: 1, activo: 1, arca_cert_pem: "x", arca_key_pem: "y" }]];
    return [[]];
  },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 1, tallerId: 1, rol: "SUPERADMIN", nombre: "Mb", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("elegir página: estándar, a medida o automática", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  let n = 0;
  const call = async (method, url, body, token = tok()) => {
    const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.32.0.${++n}` }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  try {
    let r = await call("PUT", "/superadmin/talleres/5/pagina", { pagina: "fischer" });
    assert.equal(r.status, 200); assert.equal(filas.get(5), "fischer");
    r = await call("GET", "/public/taller-x");
    assert.equal(r.body.data.pagina, "fischer", "la página pública informa cuál mostrar");
    r = await call("GET", "/superadmin/talleres");
    assert.equal(r.body.data[0].pagina, "fischer");
    assert.equal(r.body.data[0].arca_cert_pem, undefined);

    r = await call("PUT", "/superadmin/talleres/5/pagina", { pagina: "estandar" });
    assert.equal(filas.get(5), "estandar");
    r = await call("PUT", "/superadmin/talleres/5/pagina", { pagina: "inventada" });
    assert.equal(r.status, 400);
    r = await call("PUT", "/superadmin/talleres/99/pagina", { pagina: "sp" });
    assert.equal(r.status, 404);
    r = await call("PUT", "/superadmin/talleres/5/pagina", { pagina: "auto" });
    assert.equal(filas.has(5), false, "automática = sin fila");
    r = await call("GET", "/public/taller-x");
    assert.equal(r.body.data.pagina, null);

    r = await call("PUT", "/superadmin/talleres/5/pagina", { pagina: "sp" }, tok({ rol: "ADMIN" }));
    assert.equal(r.status, 403);
  } finally { server.close(); }
});
