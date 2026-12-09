// Cuenta corriente y transferencias entre billeteras: guardadas por taller en la base.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let tablas = true;
let seq = 0;
const movs = [];
const transf = [];
const ventasInsert = [];
const err = (code) => Object.assign(new Error(code), { code });
const conn = {
  async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
  async query(sql, params = []) {
    if (/INSERT INTO ventas_mostrador/.test(sql)) { ventasInsert.push(params); return [{ insertId: 77 }]; }
    if (/INSERT INTO cuenta_corriente_mov/.test(sql)) {
      if (!tablas) throw err("ER_NO_SUCH_TABLE");
      movs.push({ id: ++seq, taller_id: params[0], fecha: params[1] || "2026-12-09", entidad: params[2], tipo: /'CARGO_CLIENTE'/.test(sql) ? "CARGO_CLIENTE" : params[3], monto: /'CARGO_CLIENTE'/.test(sql) ? params[3] : params[3] });
      return [{ insertId: seq }];
    }
    return [[]];
  },
};
const fakePool = {
  async getConnection() { return conn; },
  async execute() { return [[]]; },
  async query(sql, params = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    // Toda lectura o borrado de estas tablas tiene que filtrar por taller.
    if (/(SELECT|DELETE).*(cuenta_corriente_mov|transferencias_caja)/s.test(sql) && !/taller_id = \?/.test(sql)) {
      throw new Error("consulta sin filtro de taller: " + sql);
    }
    if (/FROM cuenta_corriente_mov/.test(sql) && /SELECT/.test(sql)) {
      if (!tablas) throw err("ER_NO_SUCH_TABLE");
      return [movs.filter((m) => m.taller_id === params[0])];
    }
    if (/INSERT INTO cuenta_corriente_mov/.test(sql)) {
      if (!tablas) throw err("ER_NO_SUCH_TABLE");
      movs.push({ id: ++seq, taller_id: params[0], fecha: params[1] || "2026-12-09", entidad: params[2], tipo: params[3], monto: params[4], metodo_pago: params[5], notas: params[6] });
      return [{ insertId: seq }];
    }
    if (/DELETE FROM cuenta_corriente_mov/.test(sql)) {
      const i = movs.findIndex((m) => m.id === params[0] && m.taller_id === params[1] && m.tipo !== "PAGO_PROVEEDOR");
      if (i < 0) return [{ affectedRows: 0 }];
      movs.splice(i, 1); return [{ affectedRows: 1 }];
    }
    if (/FROM transferencias_caja/.test(sql) && /SELECT/.test(sql)) return [transf.filter((t) => t.taller_id === params[0] && t.fecha === params[1])];
    if (/INSERT INTO transferencias_caja/.test(sql)) {
      if (!tablas) throw err("ER_NO_SUCH_TABLE");
      transf.push({ id: ++seq, taller_id: params[0], fecha: params[1] || "2026-12-09", origen: params[2], destino: params[3], monto: params[4], nota: params[5] });
      return [{ insertId: seq }];
    }
    if (/DELETE FROM transferencias_caja/.test(sql)) {
      const i = transf.findIndex((t) => t.id === params[0] && t.taller_id === params[1]);
      if (i < 0) return [{ affectedRows: 0 }];
      transf.splice(i, 1); return [{ affectedRows: 1 }];
    }
    return [[]];
  },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "Diego", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("cuenta corriente y transferencias", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (method, url, body, token = tok()) => {
    const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.30.0.${++n}` }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 40));
    return { status: r.status, body: j };
  };
  try {
    // --- cuenta corriente
    let r = await call("POST", "/api/gestion/cuenta-corriente", { entidad: "Juan Pérez", tipo: "COBRO_CLIENTE", monto: 5000, metodo_pago: "EFECTIVO" });
    assert.equal(r.status, 201);
    assert.equal(movs.length, 1);
    assert.equal(movs[0].taller_id, 4);
    assert.equal((await call("POST", "/api/gestion/cuenta-corriente", { entidad: "", tipo: "COBRO_CLIENTE", monto: 5 })).status, 400);
    assert.equal((await call("POST", "/api/gestion/cuenta-corriente", { entidad: "X", tipo: "COBRO_CLIENTE", monto: 0 })).status, 400);
    assert.equal((await call("POST", "/api/gestion/cuenta-corriente", { entidad: "X", tipo: "COBRO_CLIENTE", monto: -3 })).status, 400);
    assert.equal((await call("POST", "/api/gestion/cuenta-corriente", { entidad: "X", tipo: "OTRO", monto: 3 })).status, 400);
    assert.equal((await call("POST", "/api/gestion/cuenta-corriente", { entidad: "X", tipo: "PAGO_PROVEEDOR", monto: 3 })).status, 400, "pago a proveedor solo desde el pago real");
    assert.equal((await call("POST", "/api/gestion/cuenta-corriente", { entidad: "X", tipo: "COBRO_CLIENTE", monto: 3 }, tok({ rol: "MECANICO" }))).status, 403);
    assert.equal(movs.length, 1);

    r = await call("GET", "/api/gestion/cuenta-corriente");
    assert.equal(r.status, 200); assert.equal(r.body.data.length, 1);
    assert.equal((await call("GET", "/api/gestion/cuenta-corriente", null, tok({ tallerId: 9 }))).body.data.length, 0, "otro taller no ve nada");
    assert.equal((await call("GET", "/api/gestion/cuenta-corriente", null, tok({ rol: "MECANICO" }))).status, 403);

    // importar lo que había en el navegador
    r = await call("POST", "/api/gestion/cuenta-corriente/importar", { movimientos: [
      { fecha: "2026-12-01", entidad: "Ana", tipo: "CARGO_CLIENTE", monto: 12000, notas: "Venta" },
      { fecha: "2026-12-02", entidad: "Distribuidora", tipo: "PAGO_PROVEEDOR", monto: 3000, metodo_pago: "EFECTIVO" },
    ] });
    assert.equal(r.status, 201); assert.equal(r.body.data.importados, 2); assert.equal(movs.length, 3);
    r = await call("POST", "/api/gestion/cuenta-corriente/importar", { movimientos: [{ entidad: "Ok", tipo: "CARGO_CLIENTE", monto: 1 }, { entidad: "Mal", tipo: "CARGO_CLIENTE", monto: -1 }] });
    assert.equal(r.status, 400); assert.equal(movs.length, 3, "si uno es inválido no se importa ninguno");

    // anular
    const idCobro = movs[0].id, idProv = movs[2].id;
    assert.equal((await call("DELETE", `/api/gestion/cuenta-corriente/${idCobro}`, null, tok({ tallerId: 9 }))).status, 404, "no se anula el de otro taller");
    assert.equal((await call("DELETE", `/api/gestion/cuenta-corriente/${idProv}`)).status, 404, "pago a proveedor no se anula acá");
    assert.equal((await call("DELETE", `/api/gestion/cuenta-corriente/${idCobro}`)).status, 200);

    // venta a cuenta corriente deja el cargo; al contado no
    const antes = movs.length;
    r = await call("POST", "/api/gestion/ventas-mostrador", { descripcion: "Aceite", cantidad: 2, precio_unitario: 5000, cliente_nombre: "Luis", condicion: "CTA_CTE", descontar_stock: false });
    assert.equal(r.status, 201);
    assert.equal(movs.length, antes + 1);
    const cargo = movs[movs.length - 1];
    assert.equal(cargo.tipo, "CARGO_CLIENTE"); assert.equal(cargo.entidad, "Luis"); assert.equal(Number(cargo.monto), 10000);
    await call("POST", "/api/gestion/ventas-mostrador", { descripcion: "Filtro", cantidad: 1, precio_unitario: 3000, condicion: "CONTADO", descontar_stock: false });
    assert.equal(movs.length, antes + 1, "al contado no genera cargo");

    // --- transferencias
    r = await call("POST", "/api/gestion/transferencias", { fecha: "2026-12-09", origen: "EFECTIVO", destino: "BANCO", monto: 20000, nota: "Depósito" });
    assert.equal(r.status, 201);
    assert.equal((await call("POST", "/api/gestion/transferencias", { origen: "EFECTIVO", destino: "EFECTIVO", monto: 5 })).status, 400);
    assert.equal((await call("POST", "/api/gestion/transferencias", { origen: "EFECTIVO", destino: "CAJA_FUERTE", monto: 5 })).status, 400);
    assert.equal((await call("POST", "/api/gestion/transferencias", { origen: "EFECTIVO", destino: "BANCO", monto: 0 })).status, 400);
    assert.equal((await call("POST", "/api/gestion/transferencias", { origen: "EFECTIVO", destino: "BANCO", monto: 5, fecha: "ayer" })).status, 400);
    assert.equal((await call("POST", "/api/gestion/transferencias", { origen: "EFECTIVO", destino: "BANCO", monto: 5 }, tok({ rol: "MECANICO" }))).status, 403);
    r = await call("GET", "/api/gestion/transferencias?fecha=2026-12-09");
    assert.equal(r.body.data.length, 1); assert.equal(r.body.data[0].monto, 20000);
    assert.equal((await call("GET", "/api/gestion/transferencias?fecha=2026-12-08")).body.data.length, 0, "otro día no la ve");
    assert.equal((await call("GET", "/api/gestion/transferencias?fecha=2026-12-09", null, tok({ tallerId: 9 }))).body.data.length, 0);
    assert.equal((await call("GET", "/api/gestion/transferencias")).status, 400);
    const idT = transf[0].id;
    assert.equal((await call("DELETE", `/api/gestion/transferencias/${idT}`, null, tok({ tallerId: 9 }))).status, 404);
    assert.equal((await call("DELETE", `/api/gestion/transferencias/${idT}`)).status, 200);
    assert.equal(transf.length, 0);

    // --- sin las tablas: no se pierde nada en silencio
    tablas = false;
    assert.equal((await call("GET", "/api/gestion/cuenta-corriente")).status, 200);
    r = await call("POST", "/api/gestion/cuenta-corriente", { entidad: "X", tipo: "COBRO_CLIENTE", monto: 5 });
    assert.equal(r.status, 503); assert.match(r.body.message, /crear-cuenta-corriente-transferencias\.sql/);
    r = await call("POST", "/api/gestion/transferencias", { origen: "EFECTIVO", destino: "BANCO", monto: 5 });
    assert.equal(r.status, 503);
    r = await call("POST", "/api/gestion/ventas-mostrador", { descripcion: "Aceite", precio_unitario: 100, condicion: "CTA_CTE", descontar_stock: false });
    assert.equal(r.status, 201, "la venta no se frena si faltan las tablas");
  } finally { server.close(); }
});
