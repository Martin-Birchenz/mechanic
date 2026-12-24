// Prueba de integración de la facturación ARCA. Se corre dos veces:
//   ARCA_SIMULAR no definido  -> modo normal (producción)
//   ARCA_SIMULAR=true         -> modo de prueba explícito
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..", "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const MODO_PRUEBA = process.env.ARCA_SIMULAR === "true";

const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

// ---------- Base simulada ----------
const talleres = {
  1: { id: 1, nombre: "Sin certificado (HOMO)", cuit: "20111111111", condicion_iva: "MONO", pto_vta: 1, arca_ambiente: "HOMO", arca_cert_pem: null, arca_key_pem: null },
  2: { id: 2, nombre: "Con certificado (PROD)", cuit: "20222222222", condicion_iva: "MONO", pto_vta: 1, arca_ambiente: "PROD", arca_cert_pem: "CERT-SECRETO", arca_key_pem: "CLAVE-SECRETA" },
  3: { id: 3, nombre: "Con certificado (HOMO)", cuit: "20333333333", condicion_iva: "MONO", pto_vta: 1, arca_ambiente: "HOMO", arca_cert_pem: "CERT-SECRETO", arca_key_pem: "CLAVE-SECRETA" },
  4: { id: 4, nombre: "Sin certificado (PROD)", cuit: "20444444444", condicion_iva: "MONO", pto_vta: 1, arca_ambiente: "PROD", arca_cert_pem: null, arca_key_pem: null },
};
const comprobantes = [
  // Heredados de antes del cambio (CAE inventado: 14 caracteres hexadecimales con letras)
  { id: 900, taller_id: 1, orden_id: 99, venta_mostrador_id: null, cbte_tipo: 11, pto_vta: 1, cbte_nro: 41, importe_total: 500, cae: "A1B2C3D4E5F601", cae_vto: "20260101", estado: "APROBADO" },
  // Uno con forma de CAE real (14 dígitos): así se vería uno emitido de verdad
  { id: 901, taller_id: 1, orden_id: 98, venta_mostrador_id: null, cbte_tipo: 11, pto_vta: 1, cbte_nro: 42, importe_total: 700, cae: "71234567890123", cae_vto: "20260101", estado: "APROBADO" },
];
let siguienteId = 1000;
const ventas = [];

const fakePool = {
  async query(sql, params = []) {
    let m;
    if (/SELECT id, nombre, cuit, condicion_iva, pto_vta, arca_ambiente, arca_cert_pem, arca_key_pem/.test(sql)) {
      const t = talleres[params[0]];
      return [t ? [t] : []];
    }
    if (/SELECT \* FROM talleres WHERE id = \?/.test(sql)) {
      const t = talleres[params[0]];
      return [t ? [{ ...t }] : []];
    }
    if (/COALESCE\(MAX\(cbte_nro\), 0\) AS ultimo_nro/.test(sql)) {
      const [tallerId, pto, tipo] = params;
      const nros = comprobantes.filter((c) => c.taller_id === tallerId && c.pto_vta === pto && c.cbte_tipo === tipo).map((c) => c.cbte_nro);
      return [[{ ultimo_nro: nros.length ? Math.max(...nros) : 0 }]];
    }
    if ((m = sql.match(/FROM comprobantes_arca\s+WHERE taller_id = \? AND (orden_id|venta_mostrador_id) = \? AND \(estado = 'APROBADO'/))) {
      if (params[1] === 777) throw new Error("fallo simulado de la consulta de comprobantes");
      const fila = [...comprobantes].reverse().find((c) => c.taller_id === params[0] && c[m[1]] === params[1] && ["APROBADO", "PRUEBA"].includes(c.estado));
      return [fila ? [fila] : []];
    }
    if (/INSERT INTO comprobantes_arca/.test(sql)) {
      const [taller_id, orden_id, venta_mostrador_id, cbte_tipo, pto_vta, cbte_nro, , , importe_total, , , cae, cae_vto, estado] = params;
      const id = siguienteId++;
      comprobantes.push({ id, taller_id, orden_id, venta_mostrador_id, cbte_tipo, pto_vta, cbte_nro, importe_total, cae, cae_vto, estado });
      return [{ insertId: id }];
    }
    return [[]];
  },
  async execute() { return [[]]; },
  async getConnection() {
    return {
      release() {}, async beginTransaction() {}, async commit() {}, async rollback() {},
      async query(sql) {
        if (/INSERT INTO ventas_mostrador/.test(sql)) { ventas.push(1); return [{ insertId: 55 }]; }
        return [[]];
      },
    };
  },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };

// El detalle de la orden viene de otro repositorio que no es el que se prueba acá.
const otRepo = require(path.join(BACKEND, "src/repositories/ot.repository"));
otRepo.findById = async (tallerId, id) => ({ id, estado: "LISTO", total_final: 1000 + id, saldo_pendiente: 0 });

const app = require(path.join(BACKEND, "src/app"));

const tok = (tallerId, rol = "ADMIN") => jwt.sign({ userId: 1, tallerId, rol }, process.env.JWT_SECRET, { expiresIn: "1h" });

let fails = 0;
const fallidas = [];
const check = (name, cond, extra = "") => {
  if (!cond) { fails += 1; fallidas.push(name); }
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra !== "" ? "  -> " + extra : ""}`);
};

async function main() {
  console.log(`\n##### MODO: ${MODO_PRUEBA ? "PRUEBA (ARCA_SIMULAR=true)" : "NORMAL (sin ARCA_SIMULAR)"} #####`);
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (method, url, { tok: t, body } = {}) => {
    const headers = { "Content-Type": "application/json", "X-Forwarded-For": `10.9.0.${++n}` };
    if (t) headers.Authorization = `Bearer ${t}`;
    const res = await fetch(base + url, { method, headers, body: body !== undefined && !["GET", "HEAD"].includes(method) ? JSON.stringify(body) : undefined });
    let json = {};
    try { json = await res.json(); } catch {}
    return { status: res.status, json, texto: JSON.stringify(json) };
  };
  const antes = comprobantes.length;
  let r;

  if (!MODO_PRUEBA) {
    console.log("\n== Modo normal: sin el modo de prueba no se inventa nada ==");
    r = await call("POST", "/api/ordenes/1/facturar-arca", { tok: tok(1), body: {} });
    check("taller SIN certificado -> 409 con mensaje claro", r.status === 409 && /certificado/i.test(r.json.message), `${r.status} ${r.json.message}`);
    check("no se creó ningún comprobante", comprobantes.length === antes);
    r = await call("POST", "/api/ordenes/1/facturar-arca", { tok: tok(3), body: {} });
    check("sin certificado de GestoCar en el servidor (HOMO) -> 409, no inventa nada", r.status === 409 && /certificado de ARCA de pruebas/.test(r.json.message), `${r.status} ${r.json.message}`);
    r = await call("POST", "/api/ordenes/1/facturar-arca", { tok: tok(2), body: {} });
    check("sin certificado de GestoCar en el servidor (PROD) -> 409, tampoco inventa", r.status === 409 && /producción/.test(r.json.message), `${r.status} ${r.json.message}`);
    check("sigue sin crearse ningún comprobante", comprobantes.length === antes);
    r = await call("POST", "/api/ordenes/1/facturar-arca", { tok: tok(1, "MECANICO"), body: {} });
    check("MECANICO -> 403", r.status === 403, r.status);

    console.log("\n== Venta de mostrador: la venta no se pierde ==");
    const venta = { descripcion: "Filtro de aceite", precio_unitario: 5000, cantidad: 1, descontar_stock: false };
    r = await call("POST", "/api/gestion/ventas-mostrador", { tok: tok(1), body: { ...venta, facturar_arca: true } });
    check("pidiendo factura sin certificado: 201 (la venta se guardó)", r.status === 201 && r.json.data.id === 55, `${r.status}`);
    check("sin comprobante y con advertencia que explica el motivo", r.json.data.comprobante_arca === null && /se registró/.test(r.json.data.advertencia_arca || "") && /certificado/.test(r.json.data.advertencia_arca || ""), r.json.data?.advertencia_arca);
    r = await call("POST", "/api/gestion/ventas-mostrador", { tok: tok(1), body: venta });
    check("sin pedir factura: 201 y sin advertencia", r.status === 201 && r.json.data.advertencia_arca === null, r.status);

    console.log("\n== Datos del taller para el panel ==");
    r = await call("GET", "/api/gestion/mi-taller", { tok: tok(3, "MECANICO") });
    check("arca_configurado=true y arca_simulacion=false", r.json.data?.arca_configurado === true && r.json.data?.arca_simulacion === false, `${r.json.data?.arca_configurado} ${r.json.data?.arca_simulacion}`);
    check("la clave y el certificado no salen", !/CERT-SECRETO|CLAVE-SECRETA|arca_key_pem|arca_cert_pem/.test(r.texto));
    r = await call("GET", "/api/gestion/mi-taller", { tok: tok(1) });
    check("taller sin certificado: arca_configurado=false", r.json.data?.arca_configurado === false);
  } else {
    console.log("\n== Modo de prueba: se puede emitir, pero siempre identificado ==");
    r = await call("POST", "/api/ordenes/1/facturar-arca", { tok: tok(1), body: {} });
    check("taller sin certificado + modo prueba -> 201", r.status === 201, r.status);
    const c = r.json.data || {};
    check("el CAE empieza con SIM, tiene 14 caracteres y NO es numérico", /^SIM[0-9A-F]{11}$/.test(c.cae || ""), c.cae);
    check("marcado como simulado", c.simulado === true);
    check("el mensaje dice que es DE PRUEBA y sin validez fiscal", /PRUEBA/.test(r.json.message) && /sin validez fiscal/.test(r.json.message), r.json.message);
    check("continúa la numeración (43 tras los heredados 41 y 42)", c.cbte_nro === 43, c.cbte_nro);

    r = await call("POST", "/api/ordenes/1/facturar-arca", { tok: tok(1), body: {} });
    check("la misma orden no se factura dos veces -> 409", r.status === 409 && /ya tiene emitido el comprobante 0001-00000043/.test(r.json.message), `${r.status} ${r.json.message}`);
    r = await call("POST", "/api/ordenes/2/facturar-arca", { tok: tok(1), body: {} });
    check("otra orden sí: 201 con el número siguiente (44)", r.status === 201 && r.json.data.cbte_nro === 44, `${r.status} ${r.json.data?.cbte_nro}`);
    r = await call("POST", "/api/ordenes/6/facturar-arca", { tok: tok(1), body: { importe_total: 0 } });
    check("importe 0 -> 400", r.status === 400, r.status);

    r = await call("POST", "/api/ordenes/3/facturar-arca", { tok: tok(2), body: {} });
    check("taller en PROD de ARCA -> 409 aunque haya modo prueba", r.status === 409 && /producción/.test(r.json.message), `${r.status} ${r.json.message}`);
    r = await call("POST", "/api/ordenes/3/facturar-arca", { tok: tok(4), body: {} });
    check("taller sin certificado en PROD -> 409", r.status === 409 && /producción/.test(r.json.message), r.status);
    r = await call("POST", "/api/ordenes/5/facturar-arca", { tok: tok(3), body: {} });
    check("taller con certificado en HOMO + modo prueba -> 201 simulado", r.status === 201 && r.json.data.simulado === true, r.status);

    console.log("\n== Venta de mostrador en modo prueba ==");
    r = await call("POST", "/api/gestion/ventas-mostrador", { tok: tok(1), body: { descripcion: "Aceite", precio_unitario: 8000, descontar_stock: false, facturar_arca: true } });
    check("la venta sale con comprobante de prueba", r.status === 201 && r.json.data.comprobante_arca?.simulado === true && r.json.data.advertencia_arca === null, r.status);

    console.log("\n== Datos del taller para el panel ==");
    r = await call("GET", "/api/gestion/mi-taller", { tok: tok(1) });
    check("arca_simulacion=true para que el panel muestre el aviso", r.json.data?.arca_simulacion === true);
  }

  console.log("\n== Detalle de la orden devuelve su comprobante ==");
  r = await call("GET", "/api/ordenes/98", { tok: tok(1, "MECANICO") });
  check("CAE de 14 dígitos numéricos -> simulado=false", r.status === 200 && r.json.data.comprobante_arca?.simulado === false, `${r.status} simulado=${r.json.data?.comprobante_arca?.simulado}`);
  r = await call("GET", "/api/ordenes/99", { tok: tok(1) });
  check("comprobante heredado (CAE hexadecimal inventado) -> simulado=true", r.json.data.comprobante_arca?.simulado === true && r.json.data.comprobante_arca?.numero === "0001-00000041", `${r.json.data?.comprobante_arca?.numero}`);
  if (MODO_PRUEBA) {
    r = await call("GET", "/api/ordenes/1", { tok: tok(1) });
    check("la orden recién facturada muestra su comprobante de prueba", r.json.data.comprobante_arca?.simulado === true && r.json.data.comprobante_arca?.numero === "0001-00000043", r.json.data?.comprobante_arca?.numero);
  } else {
    r = await call("GET", "/api/ordenes/1", { tok: tok(1) });
    check("orden sin comprobante -> comprobante_arca null", r.status === 200 && r.json.data.comprobante_arca === null, r.status);
  }
  r = await call("GET", "/api/ordenes/777", { tok: tok(1) });
  check("si la consulta del comprobante falla, la orden igual se abre (200)", r.status === 200 && r.json.data.comprobante_arca === null && r.json.data.id === 777, r.status);

  server.close();
  assert.equal(fails, 0, `Fallaron ${fails} verificaciones: ${fallidas.join(" | ")}`);
}

module.exports = { main };
