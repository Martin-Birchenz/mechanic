// Papelera: al borrar se guarda copia; se puede recuperar (con hijos) y queda aislada por taller.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let REP, PAQ, ITEMS, PAP, INS, idPap, ocupado;
const reset = () => {
  REP = [{ id: 5, taller_id: 4, nombre: "Filtro", codigo: "F1", stock_actual: 3, creado: new Date("2026-12-01T12:00:00Z") }];
  PAQ = [{ id: 8, taller_id: 4, nombre: "Service" }]; ITEMS = [{ id: 1, paquete_id: 8, stock_item_id: 5, cantidad: 1 }, { id: 2, paquete_id: 8, stock_item_id: 6, cantidad: 2 }];
  PAP = []; INS = []; idPap = 0; ocupado = false;
};
reset();
const run = async (sql, p = []) => {
  if (/CREATE TABLE/.test(sql)) return [{}];
  if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
  if (/^\s*SELECT \* FROM repuestos_stock WHERE id/.test(sql)) return [REP.filter((r) => r.id === p[0] && r.taller_id === p[1])];
  if (/^\s*SELECT \* FROM paquetes_servicio WHERE id/.test(sql)) return [PAQ.filter((r) => r.id === p[0] && r.taller_id === p[1])];
  if (/^\s*SELECT \* FROM paquete_servicio_items/.test(sql)) return [ITEMS.filter((r) => r.paquete_id === p[0])];
  if (/INSERT INTO papelera/.test(sql)) { PAP.push({ id: ++idPap, taller_id: p[0], tipo: p[1], nombre: p[2], datos: p[3], borrado_en: "2026-12-18" }); return [{ insertId: idPap }]; }
  if (/DELETE FROM repuestos_stock/.test(sql)) { REP = REP.filter((r) => r.id !== Number(p[0])); return [{ affectedRows: 1 }]; }
  if (/DELETE FROM paquetes_servicio/.test(sql)) { PAQ = PAQ.filter((r) => r.id !== Number(p[0])); return [{ affectedRows: 1 }]; }
  if (/DELETE FROM papelera WHERE taller_id = \? AND borrado_en/.test(sql)) return [{}];
  if (/SELECT id, tipo, nombre, borrado_en FROM papelera/.test(sql)) return [PAP.filter((x) => x.taller_id === p[0])];
  if (/SELECT \* FROM papelera WHERE id/.test(sql)) return [PAP.filter((x) => x.id === p[0] && x.taller_id === p[1])];
  if (/DELETE FROM papelera WHERE id/.test(sql)) { PAP = PAP.filter((x) => x.id !== p[0]); return [{ affectedRows: 1 }]; }
  if (/^\s*INSERT INTO (repuestos_stock|paquetes_servicio|paquete_servicio_items) /.test(sql)) {
    const tabla = sql.match(/INSERT INTO (\w+)/)[1];
    const cols = [...sql.matchAll(/`(\w+)`/g)].map((m) => m[1]);
    const o = Object.fromEntries(cols.map((c, i) => [c, p[i]]));
    if (ocupado && o.id === 5 && tabla === "repuestos_stock") { ocupado = false; throw Object.assign(new Error("dup"), { code: "ER_DUP_ENTRY" }); }
    INS.push({ tabla, o }); return [{ insertId: o.id || 99 }];
  }
  return [[]];
};
const conn = { beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release() {}, query: run };
const pool = { query: run, execute: async () => [[]], getConnection: async () => conn };
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: pool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (rol = "ADMIN", tallerId = 4) => jwt.sign({ userId: 7, tallerId, rol, nombre: "D" }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("papelera: borrar, ver y recuperar", async () => {
  reset();
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/gestion`;
  let n = 0;
  const call = async (method, url, rol = "ADMIN", tallerId = 4) => {
    const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok(rol, tallerId)}`, "X-Forwarded-For": `172.31.0.${++n}` } });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 25));
    return { status: r.status, body: j };
  };
  try {
    assert.equal((await call("GET", "/papelera", "MECANICO")).status, 403);
    assert.equal((await call("DELETE", "/stock/5")).status, 200);
    assert.equal(REP.length, 0, "se borró");
    assert.equal(PAP.length, 1);
    assert.equal((await call("DELETE", "/paquetes/8")).status, 200);
    let r = await call("GET", "/papelera");
    assert.deepEqual(r.body.data.map((x) => x.etiqueta).sort(), ["Paquete de servicio", "Repuesto / producto"]);
    assert.equal((await call("GET", "/papelera", "ADMIN", 9)).body.data.length, 0, "otro taller no ve nada");
    assert.equal((await call("POST", "/papelera/1/restaurar", "ADMIN", 9)).status, 404, "otro taller no recupera");

    // recuperar el repuesto: vuelve con su número y la fecha intacta
    r = await call("POST", "/papelera/1/restaurar");
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const rep = INS.find((x) => x.tabla === "repuestos_stock").o;
    assert.equal(rep.id, 5); assert.equal(rep.nombre, "Filtro"); assert.equal(rep.taller_id, 4);
    assert.ok(rep.creado instanceof Date && rep.creado.toISOString() === "2026-12-01T12:00:00.000Z");
    assert.equal(PAP.length, 1);

    // recuperar el paquete: vuelve con sus 2 ítems apuntando al paquete
    r = await call("POST", "/papelera/2/restaurar");
    assert.equal(r.status, 200);
    const hijos = INS.filter((x) => x.tabla === "paquete_servicio_items");
    assert.equal(hijos.length, 2); assert.ok(hijos.every((h) => h.o.paquete_id === 8 && h.o.id === undefined));
    assert.equal(PAP.length, 0);
    assert.equal((await call("POST", "/papelera/2/restaurar")).status, 404, "no se recupera dos veces");

    // si el número ya lo ocupa otro, se recupera con número nuevo
    REP = [{ id: 5, taller_id: 4, nombre: "Filtro", codigo: "F1" }];
    await call("DELETE", "/stock/5"); ocupado = true; INS.length = 0;
    r = await call("POST", `/papelera/${PAP[0].id}/restaurar`);
    assert.equal(r.status, 200);
    assert.equal(INS.find((x) => x.tabla === "repuestos_stock").o.id, undefined, "sin número viejo");
  } finally { server.close(); }
});
