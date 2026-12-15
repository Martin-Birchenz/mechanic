// Importar clientes/vehículos y proveedores: no duplica, no pisa y no mezcla talleres.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let CLIENTES, VEHICULOS, PROVEEDORES, id, log, fallar;
const reset = () => {
  CLIENTES = [{ id: 1, taller_id: 4, nombre_completo: "Juan Pérez", telefono: "3435111111", deleted_at: null }, { id: 2, taller_id: 9, nombre_completo: "Ajeno", telefono: "3435999999", deleted_at: null }];
  VEHICULOS = [{ id: 1, taller_id: 4, cliente_id: 1, patente: "AA111AA" }, { id: 2, taller_id: 9, cliente_id: 2, patente: "ZZ999ZZ" }];
  PROVEEDORES = [{ id: 1, taller_id: 4, nombre: "Auto Náutica" }, { id: 2, taller_id: 9, nombre: "Ajeno SA" }];
  id = 100; log = []; fallar = false;
};
reset();
const conn = {
  async beginTransaction() { this.snap = JSON.stringify([CLIENTES, VEHICULOS, PROVEEDORES]); },
  async commit() { log.push("commit"); },
  async rollback() { log.push("rollback"); [CLIENTES, VEHICULOS, PROVEEDORES] = JSON.parse(this.snap); },
  release() {},
  async query(sql, params = []) {
    if (/FROM clientes WHERE taller_id = \? AND deleted_at IS NULL AND telefono IN/.test(sql)) return [CLIENTES.filter((c) => c.taller_id === params[0] && params[1].includes(c.telefono))];
    if (/FROM vehiculos WHERE taller_id = \? AND patente IN/.test(sql)) return [VEHICULOS.filter((v) => v.taller_id === params[0] && params[1].includes(v.patente))];
    if (/INSERT INTO clientes/.test(sql)) { if (fallar) throw new Error("falla simulada"); const [t, n, tel] = params; CLIENTES.push({ id: ++id, taller_id: t, nombre_completo: n, telefono: tel, deleted_at: null }); return [{ insertId: id }]; }
    if (/INSERT INTO vehiculos/.test(sql)) { const [t, c, p, marca, modelo, anio, km] = params; VEHICULOS.push({ id: ++id, taller_id: t, cliente_id: c, patente: p, marca, modelo, anio, km }); return [{ insertId: id }]; }
    if (/SELECT nombre FROM proveedores WHERE taller_id = \?/.test(sql)) return [PROVEEDORES.filter((p) => p.taller_id === params[0])];
    if (/INSERT INTO proveedores/.test(sql)) { for (const [t, nombre, telefono, rubro] of params[0]) PROVEEDORES.push({ id: ++id, taller_id: t, nombre, telefono, rubro }); return [{ affectedRows: params[0].length }]; }
    return [[]];
  },
};
const fakePool = { async getConnection() { return Object.create(conn); }, async execute() { return [[]]; }, async query(sql) { if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }]; return [[]]; } };
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "Diego", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("importar clientes y proveedores", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (url, body, token = tok()) => {
    const r = await fetch(base + "/api/gestion" + url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.34.0.${++n}` }, body: JSON.stringify(body) });
    let j = {}; try { j = await r.json(); } catch {}
    return { status: r.status, body: j };
  };
  try {
    assert.equal((await call("/clientes/importar", { filas: [{ nombre_completo: "X" }] }, tok({ rol: "MECANICO" }))).status, 403);
    assert.equal((await call("/proveedores/importar", { filas: [{ nombre: "X" }] }, tok({ rol: "MECANICO" }))).status, 403);
    for (const malo of [{ filas: [] }, { filas: [{ nombre_completo: " " }] }, { filas: [{ nombre_completo: "A", anio: -1, patente: "A1" }] }, { filas: Array.from({ length: 101 }, () => ({ nombre_completo: "A" })) }])
      assert.equal((await call("/clientes/importar", malo)).status, 400);
    assert.equal(CLIENTES.length, 2, "lo inválido no guarda nada");

    // un cliente con dos autos, otro que ya existe, una patente que ya está, un contacto sin auto
    let r = await call("/clientes/importar", { filas: [
      { nombre_completo: "María Gómez", telefono: "3435222222", patente: "ab 123 cd", marca: "VW", modelo: "Gol", anio: 2015 },
      { nombre_completo: "maría gómez", telefono: "3435222222", patente: "XY999ZZ" },
      { nombre_completo: "Juan Pérez", telefono: "3435111111", patente: "AA111AA", marca: "Fiat" },
      { nombre_completo: "JUAN PEREZ", telefono: "3435111111", patente: "BB222BB", marca: "Fiat", modelo: "Uno" },
      { nombre_completo: "Solo contacto", telefono: "" },
    ] });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data, { clientes_nuevos: 2, clientes_existentes: 3, vehiculos_nuevos: 3, vehiculos_saltados: ["AA111AA"] });
    const maria = CLIENTES.filter((c) => c.nombre_completo === "María Gómez");
    assert.equal(maria.length, 1, "los dos autos de María cuelgan de un solo cliente");
    assert.equal(VEHICULOS.filter((v) => v.cliente_id === maria[0].id).length, 2);
    assert.ok(VEHICULOS.some((v) => v.patente === "AB123CD" && v.taller_id === 4), "la patente se normaliza");
    assert.equal(VEHICULOS.find((v) => v.patente === "XY999ZZ").modelo, "Sin especificar");
    assert.equal(CLIENTES.filter((c) => c.nombre_completo.toLowerCase().includes("juan")).length, 1, "Juan Pérez no se duplica");
    assert.equal(VEHICULOS.find((v) => v.patente === "AA111AA").cliente_id, 1, "lo existente no se pisa");

    // repetir el mismo archivo no duplica nada
    const antesC = CLIENTES.length, antesV = VEHICULOS.length;
    r = await call("/clientes/importar", { filas: [{ nombre_completo: "María Gómez", telefono: "3435222222", patente: "AB123CD" }] });
    assert.equal(CLIENTES.length, antesC); assert.equal(VEHICULOS.length, antesV);
    // la patente de otro taller no bloquea a este taller
    r = await call("/clientes/importar", { filas: [{ nombre_completo: "Nuevo", telefono: "1", patente: "ZZ999ZZ" }] });
    assert.equal(r.body.data.vehiculos_nuevos, 1);

    // falla a mitad: se deshace el lote
    const snap = JSON.stringify(CLIENTES);
    fallar = true;
    assert.equal((await call("/clientes/importar", { filas: [{ nombre_completo: "No debe quedar", telefono: "7" }] })).status, 500);
    assert.equal(JSON.stringify(CLIENTES), snap); assert.ok(log.includes("rollback"));
    fallar = false;

    // proveedores
    assert.equal((await call("/proveedores/importar", { filas: [{ nombre: " " }] })).status, 400);
    r = await call("/proveedores/importar", { filas: [{ nombre: "auto nautica" }, { nombre: "Dayco SA", telefono: "341" }, { nombre: "DAYCO sa" }, { nombre: "Ajeno SA" }] });
    assert.deepEqual(r.body.data, { creados: 2, ya_existian: 1 }, "no repite el que ya está ni los repetidos del lote; 'Ajeno SA' es de otro taller");
    assert.equal(PROVEEDORES.filter((p) => p.taller_id === 4).length, 3);
    assert.equal((await call("/importar/fin", { que: "clientes", resumen: "x" })).status, 200);
  } finally { server.close(); }
});
