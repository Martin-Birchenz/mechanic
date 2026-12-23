// Trámites del taller: el admin carga sus datos, el CUIT se valida, nadie ve ni toca los de otro taller,
// y solo la consola central (SUPERADMIN) avanza el estado.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let TR, TALLERES, sinTabla;
const reset = () => {
  TR = [{ taller_id: 9, tipo: "FACTURACION", estado: "COMPLETO", datos: JSON.stringify({ cuit: "20123456786", razon_social: "AJENO SA" }), nota_equipo: null, updated_at: null }];
  TALLERES = [{ id: 4, nombre: "Fischer", slug: "fischer", cuit: null, condicion_iva: null, pto_vta: null }, { id: 9, nombre: "Otro", slug: "otro" }];
  sinTabla = false;
};
reset();
const fakePool = {
  async execute(sql) { if (/FROM talleres/.test(sql)) return [[{ id: 4, nombre: "Fischer", slug: "fischer" }]]; return [[]]; },
  async query(sql, params = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/taller_tramites/.test(sql) && sinTabla) throw Object.assign(new Error("Table 'taller_tramites' doesn't exist"), { code: "ER_NO_SUCH_TABLE" });
    if (/SELECT estado FROM taller_tramites WHERE taller_id = \? AND tipo = \?/.test(sql)) return [TR.filter((x) => x.taller_id === params[0] && x.tipo === params[1])];
    if (/SELECT tipo, estado, datos, nota_equipo, updated_at FROM taller_tramites WHERE taller_id = \?/.test(sql)) return [TR.filter((x) => x.taller_id === params[0])];
    if (/SELECT taller_id, tipo, estado, datos/.test(sql)) return [TR];
    if (/SELECT id, nombre, slug FROM talleres/.test(sql)) return [TALLERES];
    if (/SELECT id, nombre, cuit, condicion_iva, pto_vta, arca_ambiente FROM talleres/.test(sql)) return [TALLERES.filter((t) => t.id === params[0]).map((t) => ({ ...t, arca_ambiente: "HOMO" }))];
    if (/INSERT INTO taller_tramites/.test(sql)) {
      const [taller_id, tipo, estado, datos] = params;
      const f = TR.find((x) => x.taller_id === taller_id && x.tipo === tipo);
      if (f) { f.estado = estado; f.datos = datos; } else TR.push({ taller_id, tipo, estado, datos, nota_equipo: null, updated_at: null });
      return [{ affectedRows: 1 }];
    }
    if (/UPDATE talleres SET cuit/.test(sql)) { const t = TALLERES.find((x) => x.id === params[3]); Object.assign(t, { cuit: params[0], condicion_iva: params[1], pto_vta: params[2] }); return [{ affectedRows: 1 }]; }
    if (/^SELECT cuit FROM talleres/.test(sql)) return [TALLERES.filter((t) => t.id === params[0])];
    if (/SET estado = 'COMPLETO' WHERE taller_id = \? AND tipo = 'FACTURACION' AND estado = 'ACTIVO'/.test(sql)) return [{ affectedRows: 0 }];
    if (/UPDATE taller_tramites SET estado/.test(sql)) { const f = TR.find((x) => x.taller_id === params[2] && x.tipo === params[3]); f.estado = params[0]; if (params[1] !== null) f.nota_equipo = params[1]; return [{ affectedRows: 1 }]; }
    return [[]];
  },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "Gonzalo", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

const FACT = { razon_social: "Fischer Gonzalo", cuit: "20-12345678-6", condicion_iva: "MONOTRIBUTO", domicilio_fiscal: "Calle 1, Maciá", pto_vta: "3", pto_vta_creado: true, delegacion_hecha: true };

test("trámites del taller", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (method, url, { token = tok(), body } = {}) => {
    const r = await fetch(base + url, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "X-Forwarded-For": `172.41.0.${++n}` }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    return { status: r.status, body: j };
  };
  try {
    // permisos: mecánico no; sin token no
    assert.equal((await call("GET", "/api/gestion/tramites", { token: tok({ rol: "MECANICO" }) })).status, 403);
    assert.equal((await call("PUT", "/api/gestion/tramites/FACTURACION", { token: tok({ rol: "MECANICO" }), body: { datos: FACT } })).status, 403);

    // el admin ve sus trámites (con campos para armar el formulario) y no los datos de otro taller
    let r = await call("GET", "/api/gestion/tramites");
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data.map((x) => x.tipo), ["FACTURACION", "WHATSAPP"]);
    assert.ok(r.body.data[0].campos.length > 5);
    assert.equal(r.body.data[0].estado, "PENDIENTE");
    // paso a paso: ARCA indica el CUIT de GestoCar a delegar y no pide nunca la clave
    const pasosArca = JSON.stringify(r.body.data[0].pasos);
    assert.match(pasosArca, /27-45168948-2/);
    assert.ok(!pasosArca.includes("{CUIT_GESTOCAR}"));
    assert.ok(r.body.data[0].pasos.every((p) => p.quien === "CLIENTE"));
    assert.ok(r.body.data[1].pasos.length >= 4, "WhatsApp también trae paso a paso");
    assert.ok(!JSON.stringify(r.body).includes("AJENO"), "no se filtran datos de otro taller");

    // CUIT inválido: se rechaza y no se guarda nada
    r = await call("PUT", "/api/gestion/tramites/FACTURACION", { body: { datos: { ...FACT, cuit: "20-12345678-7" } } });
    assert.equal(r.status, 400);
    assert.match(r.body.errores.cuit, /CUIT/);
    assert.ok(!TR.some((x) => x.taller_id === 4));

    // guardar de a partes: queda PENDIENTE y no toca la ficha del taller
    r = await call("PUT", "/api/gestion/tramites/FACTURACION", { body: { datos: { razon_social: "Fischer Gonzalo", cuit: "20123456786" } } });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.estado, "PENDIENTE");
    assert.equal(TALLERES[0].cuit, null);

    // sin confirmar la delegación no se completa
    r = await call("PUT", "/api/gestion/tramites/FACTURACION", { body: { datos: { ...FACT, delegacion_hecha: false } } });
    assert.equal(r.body.data.estado, "PENDIENTE");

    // completo: queda COMPLETO y la ficha del taller se actualiza (solo la de SU taller)
    r = await call("PUT", "/api/gestion/tramites/FACTURACION", { body: { datos: FACT } });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.estado, "COMPLETO");
    assert.deepEqual([TALLERES[0].cuit, TALLERES[0].condicion_iva, TALLERES[0].pto_vta], ["20123456786", "MONOTRIBUTO", 3]);
    assert.equal(TALLERES[1].cuit, undefined);
    assert.equal(TR.find((x) => x.taller_id === 9).estado, "COMPLETO");

    // trámite inexistente; el taller no se puede poner ACTIVO solo
    assert.equal((await call("PUT", "/api/gestion/tramites/INVENTADO", { body: { datos: {} } })).status, 404);
    r = await call("PUT", "/api/gestion/tramites/FACTURACION", { body: { datos: FACT, estado: "ACTIVO" } });
    assert.equal(r.body.data.estado, "COMPLETO");

    // el admin no entra a la consola central
    assert.equal((await call("GET", "/api/superadmin/tramites")).status, 403);
    assert.equal((await call("PUT", "/api/superadmin/tramites/4/FACTURACION", { body: { estado: "ACTIVO" } })).status, 403);

    // consola central: ve todos, avanza el estado y deja nota
    const sa = tok({ rol: "SUPERADMIN" });
    r = await call("GET", "/api/superadmin/tramites", { token: sa });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.length, 2);
    r = await call("PUT", "/api/superadmin/tramites/4/FACTURACION", { token: sa, body: { estado: "EN_PROCESO", nota: "Probando en homologación" } });
    assert.equal(r.status, 200);
    assert.equal(TR.find((x) => x.taller_id === 4 && x.tipo === "FACTURACION").nota_equipo, "Probando en homologación");
    assert.equal((await call("PUT", "/api/superadmin/tramites/4/FACTURACION", { token: sa, body: { estado: "NADA" } })).status, 400);
    // un taller que no completó no puede avanzar
    await call("PUT", "/api/gestion/tramites/WHATSAPP", { body: { datos: { nombre_visible: "Fischer" } } });
    r = await call("PUT", "/api/superadmin/tramites/4/WHATSAPP", { token: sa, body: { estado: "ACTIVO" } });
    assert.equal(r.status, 400);
    // si edita datos con el trámite en proceso, sigue en proceso
    r = await call("PUT", "/api/gestion/tramites/FACTURACION", { body: { datos: { ...FACT, contador_nombre: "Ana" } } });
    assert.equal(r.body.data.estado, "EN_PROCESO");

    // diagnóstico de ARCA: solo la consola central
    assert.equal((await call("POST", "/api/superadmin/arca/probar", { body: { taller_id: 4 } })).status, 403);
    r = await call("POST", "/api/superadmin/arca/probar", { token: sa, body: { taller_id: 4 } });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.ok, false, "sin certificado cargado no pasa");
    assert.match(r.body.data.pasos[0].detalle, /ARCA_HOMO_CERT_B64/);
    assert.equal((await call("POST", "/api/superadmin/arca/probar", { token: sa, body: { taller_id: "x" } })).status, 400);

    // sin la tabla: el admin igual ve el formulario; guardar avisa qué script correr
    sinTabla = true;
    assert.equal((await call("GET", "/api/gestion/tramites")).status, 200);
    r = await call("PUT", "/api/gestion/tramites/FACTURACION", { body: { datos: FACT } });
    assert.equal(r.status, 503);
    assert.match(r.body.message || "", /crear-tramites-taller\.sql/);
  } finally { server.close(); }
});
