// PDF de la factura: QR con el formato oficial de ARCA, datos fiscales, y cada taller baja solo lo suyo.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let AMBIENTE = "HOMO", FECHA = "2026-12-14";
const comp = () => ({ id: 7, taller_id: 4, cbte_tipo: 11, pto_vta: 3, cbte_nro: 42, doc_tipo: 99, doc_nro: "0", importe_total: 2420, importe_neto: 2420, importe_iva: 0, cae: "74123456789012", cae_vto: "20261224", fecha_emision: FECHA, receptor_nombre: null, receptor_domicilio: null, receptor_cond_iva: 5, detalle: JSON.stringify([{ codigo: "F1", descripcion: "Filtro de aceite", cantidad: 2, subtotal: 1210 }, { descripcion: "Mano de obra", cantidad: 1, subtotal: 1210 }]) });
const fakePool = {
  async execute(sql) { if (/FROM talleres/.test(sql)) return [[{ id: 4, nombre: "Fischer", slug: "fischer" }]]; return [[]]; },
  async query(sql, p = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/FROM comprobantes_arca WHERE id = \? AND taller_id = \?/.test(sql)) { const c = comp(); return [p[1] === c.taller_id && p[0] === c.id ? [c] : []]; }
    if (/FROM talleres WHERE id = \?/.test(sql)) return [[{ id: 4, nombre: "Mecánica Fischer", cuit: "27451689482", condicion_iva: "MONOTRIBUTO", direccion: "Calle 1", arca_ambiente: AMBIENTE }]];
    if (/FROM taller_tramites/.test(sql)) return [[{ datos: JSON.stringify({ razon_social: "FISCHER GONZALO", domicilio_fiscal: "Calle 1 100, Maciá", ingresos_brutos: "123-456", inicio_actividades: "2019-03-01" }) }]];
    return [[]];
  },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));
const pdf = require(path.join(BACKEND, "src/services/factura-pdf.service"));
// Texto del PDF tal como lo lee una persona (con poppler). Sin poppler en la máquina, se omite esa parte.
const { spawnSync } = require("child_process");
const texto = async () => {
  const { buffer } = await pdf.generarPdf(4, 7);
  const r = spawnSync("pdftotext", ["-layout", "-", "-"], { input: buffer });
  return r.error ? null : r.stdout.toString("utf8");
};

test("QR: formato oficial de ARCA (JSON en base64 con los campos exigidos)", () => {
  // Ejemplo de la especificación de ARCA.
  const url = pdf.construirQrUrl({ fecha: "2020-10-13", cuit: "30000000007", pto_vta: 10, cbte_tipo: 1, cbte_nro: 94, importe_total: 12100, doc_tipo: 80, doc_nro: "20000000001", cae: "70417054367476" });
  assert.ok(url.startsWith("https://www.afip.gob.ar/fe/qr/?p="));
  const json = JSON.parse(Buffer.from(url.split("?p=")[1], "base64").toString("utf8"));
  assert.deepEqual(json, { ver: 1, fecha: "2020-10-13", cuit: 30000000007, ptoVta: 10, tipoCmp: 1, nroCmp: 94, importe: 12100, moneda: "PES", ctz: 1, tipoDocRec: 80, nroDocRec: 20000000001, tipoCodAut: "E", codAut: 70417054367476 });
});

test("PDF: datos fiscales, CAE, vencimiento y marca de prueba solo en homologación", async () => {
  AMBIENTE = "HOMO";
  let t = await texto();
  if (t === null) return;
  for (const frag of ["FISCHER GONZALO", "Calle 1 100, Maciá", "Responsable Monotributo", "COD. 011", "00000042", "14/12/2026", "74123456789012", "24/12/2026", "123-456", "01/03/2019", "Comprobante Autorizado", "ambiente de pruebas", "no tiene validez fiscal", "Importe Total: $", "2.420,00"]) {
    assert.ok(t.includes(frag), `falta: ${frag}`);
  }
  AMBIENTE = "PROD";
  t = await texto();
  assert.ok(!t.includes("ambiente de pruebas"), "en producción con CAE real no lleva marca de agua");
  assert.ok(t.includes("74123456789012"));
});

test("descarga: permisos, aislamiento entre talleres y errores claros", async () => {
  AMBIENTE = "PROD";
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const tok = (o) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "G", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });
  let n = 0;
  const get = (url, token = tok()) => fetch(base + url, { headers: { Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.50.0.${++n}` } });
  try {
    assert.equal((await get("/api/gestion/comprobantes/7/pdf", tok({ rol: "MECANICO" }))).status, 403);
    assert.equal((await fetch(base + "/api/gestion/comprobantes/7/pdf")).status, 401);
    let r = await get("/api/gestion/comprobantes/7/pdf");
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "application/pdf");
    assert.match(r.headers.get("content-disposition"), /attachment; filename="Factura C 0003-00000042\.pdf"/);
    assert.equal(r.headers.get("cache-control"), "private, no-store");
    assert.equal(Buffer.from(await r.arrayBuffer()).subarray(0, 4).toString(), "%PDF");
    r = await get("/api/gestion/comprobantes/7/pdf?ver=1");
    assert.match(r.headers.get("content-disposition"), /^inline/);
    // un admin de OTRO taller no puede bajarla
    assert.equal((await get("/api/gestion/comprobantes/7/pdf", tok({ tallerId: 9 }))).status, 404);
    assert.equal((await get("/api/gestion/comprobantes/abc/pdf")).status, 400);
    assert.equal((await get("/api/gestion/comprobantes/99/pdf")).status, 404);
    // factura vieja sin fecha guardada: mensaje que explica qué hacer
    FECHA = null;
    r = await get("/api/gestion/comprobantes/7/pdf");
    assert.equal(r.status, 409);
    assert.match((await r.json()).message, /agregar-datos-factura-pdf\.sql/);
  } finally { server.close(); FECHA = "2026-12-14"; }
});
