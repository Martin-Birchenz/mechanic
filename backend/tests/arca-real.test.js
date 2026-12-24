// Facturación real con ARCA (WSAA + WSFEv1), probada con un "ARCA de mentira": se firma el pedido
// de verdad (CMS) y se verifica que el XML tenga lo que ARCA exige, pero no sale a internet.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.ARCA_SIMULAR;
const forge = require(path.join(BACKEND, "node_modules/node-forge"));
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

// Certificado de prueba propio (nada que ver con ARCA real).
const keys = forge.pki.rsa.generateKeyPair(2048);
const cert = forge.pki.createCertificate();
cert.publicKey = keys.publicKey; cert.serialNumber = "01";
cert.validity.notBefore = new Date(Date.now() - 86400000); cert.validity.notAfter = new Date(Date.now() + 365 * 86400000);
cert.setSubject([{ name: "commonName", value: "gestocarhomo" }]); cert.setIssuer([{ name: "commonName", value: "Test" }]);
cert.sign(keys.privateKey, forge.md.sha256.create());
const certPem = forge.pki.certificateToPem(cert), keyPem = forge.pki.privateKeyToPem(keys.privateKey);

const TALLERES = {
  1: { id: 1, nombre: "Mono", cuit: "20123456786", condicion_iva: "MONOTRIBUTO", pto_vta: 3, arca_ambiente: "HOMO" },
  2: { id: 2, nombre: "RI", cuit: "30711111119", condicion_iva: "RESPONSABLE_INSCRIPTO", pto_vta: 2, arca_ambiente: "HOMO" },
  3: { id: 3, nombre: "Sin datos", cuit: null, condicion_iva: "MONOTRIBUTO", pto_vta: null, arca_ambiente: "HOMO" },
  4: { id: 4, nombre: "Prod sin cert", cuit: "20123456786", condicion_iva: "MONOTRIBUTO", pto_vta: 3, arca_ambiente: "PROD" },
};
let COMP = [];
let intento = null; // fila de arca_intentos
let enArca = null; // respuesta de ARCA al consultar un comprobante; null = no existe
let sinColumnasPdf = false, ultimaInsertSql = "";
const fakePool = {
  async execute(sql) { if (/FROM talleres/.test(sql)) return [[{ id: 1, nombre: "x", slug: "x" }]]; return [[]]; },
  async query(sql, p = []) {
    if (/FROM arca_intentos/.test(sql)) { const era = intento; if (/^DELETE/.test(sql)) intento = null; return [era ? [{ emision: era }] : []]; }
    if (/INTO arca_intentos/.test(sql)) { intento = p[1]; return [{}]; }
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/SELECT id, nombre, cuit, condicion_iva, pto_vta, arca_ambiente, arca_cert_pem/.test(sql)) return [[TALLERES[p[0]]].filter(Boolean)];
    if (/SELECT id, nombre, cuit, condicion_iva, pto_vta, arca_ambiente FROM talleres/.test(sql)) return [[TALLERES[p[0]]].filter(Boolean)];
    if (/FROM comprobantes_arca\s+WHERE taller_id = \? AND (orden_id|venta_mostrador_id) = \?/.test(sql)) return [COMP.filter((c) => c.taller_id === p[0] && (c.orden_id === p[1])).slice(-1)];
    if (/INSERT INTO comprobantes_arca/.test(sql) && sinColumnasPdf && /fecha_emision/.test(sql)) throw Object.assign(new Error("Unknown column 'fecha_emision'"), { code: "ER_BAD_FIELD_ERROR" });
    if (/INSERT INTO comprobantes_arca/.test(sql)) { ultimaInsertSql = sql; COMP.push({ id: COMP.length + 1, taller_id: p[0], orden_id: p[1], cbte_tipo: p[3], pto_vta: p[4], cbte_nro: p[5], importe_total: p[8], cae: p[11], cae_vto: p[12], estado: "APROBADO", extra: /fecha_emision/.test(sql) ? p.slice(14) : null }); return [{ insertId: COMP.length }]; }
    if (/FROM ordenes/.test(sql) || /total_final/.test(sql)) return [[{ id: 1, taller_id: p[0], total_final: 12100 }]];
    return [[]];
  },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };

const ws = require(path.join(BACKEND, "src/services/arca.ws"));
const arca = require(path.join(BACKEND, "src/services/arca.service"));

let llamadas, respuestaFE, ultimo;
const sobreLogin = (venceMs) => `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body><loginCmsResponse><loginCmsReturn>${`<loginTicketResponse><header><expirationTime>${new Date(Date.now() + venceMs).toISOString()}</expirationTime></header><credentials><token>TOKEN-X</token><sign>SIGN-Y</sign></credentials></loginTicketResponse>`.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</loginCmsReturn></loginCmsResponse></soapenv:Body></soapenv:Envelope>`;
const envFE = (m, inner) => `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${m}Response xmlns="http://ar.gov.afip.dif.FEV1/"><${m}Result>${inner}</${m}Result></${m}Response></soap:Body></soap:Envelope>`;
ws.usarTransporte(async (url, { body, headers }) => {
  llamadas.push({ url, body, headers });
  if (/LoginCms/.test(url)) return { status: 200, texto: sobreLogin(12 * 3600 * 1000) };
  if (/FEDummy/.test(body)) return { status: 200, texto: envFE("FEDummy", "<AppServer>OK</AppServer><DbServer>OK</DbServer><AuthServer>OK</AuthServer>") };
  if (/FECompUltimoAutorizado/.test(body)) return { status: 200, texto: envFE("FECompUltimoAutorizado", `<PtoVta>3</PtoVta><CbteTipo>11</CbteTipo><CbteNro>${ultimo}</CbteNro>`) };
  if (/FECompConsultar/.test(body)) return { status: 200, texto: envFE("FECompConsultar", enArca || "<Errors><Err><Code>602</Code><Msg>No existen datos</Msg></Err></Errors>") };
  if (!respuestaFE) throw new Error("socket hang up");
  return { status: 200, texto: respuestaFE };
});
const APROBADA = `<FeCabResp><Resultado>A</Resultado></FeCabResp><FeDetResp><FECAEDetResponse><Resultado>A</Resultado><CAE>74123456789012</CAE><CAEFchVto>20261224</CAEFchVto></FECAEDetResponse></FeDetResp>`;
const RECHAZADA = `<FeCabResp><Resultado>R</Resultado></FeCabResp><FeDetResp><FECAEDetResponse><Resultado>R</Resultado><Observaciones><Obs><Code>10016</Code><Msg>Numero de comprobante invalido</Msg></Obs></Observaciones></FECAEDetResponse></FeDetResp><Errors><Err><Code>600</Code><Msg>CUIT sin permiso</Msg></Err></Errors>`;
const reset = () => { llamadas = []; ultimo = 41; respuestaFE = envFE("FECAESolicitar", APROBADA); ws.limpiarTickets(); COMP = []; intento = enArca = null; };

test("WSAA: el pedido va firmado de verdad y pide el servicio wsfe", async () => {
  reset();
  const fs = require("fs"), os = require("os"), { spawnSync } = require("child_process");
  const cms = ws.firmarTRA(ws.armarTRA(), certPem, keyPem);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cms-"));
  fs.writeFileSync(path.join(dir, "t.der"), Buffer.from(cms, "base64"));
  fs.writeFileSync(path.join(dir, "c.pem"), certPem);
  // OpenSSL verifica la firma y devuelve el contenido firmado.
  const r = spawnSync("openssl", ["smime", "-verify", "-inform", "DER", "-in", path.join(dir, "t.der"), "-noverify", "-certfile", path.join(dir, "c.pem"), "-out", path.join(dir, "out.xml")]);
  if (r.error) return; // sin openssl en esta máquina: se omite
  assert.equal(r.status, 0, String(r.stderr));
  const tra = fs.readFileSync(path.join(dir, "out.xml"), "utf8");
  assert.match(tra, /<service>wsfe<\/service>/);
  assert.match(tra, /<loginTicketRequest version="1.0">/);
  assert.match(tra, /<uniqueId>\d+<\/uniqueId>/);
});

test("emitir real: Monotributo, número siguiente de ARCA, CAE real, token reutilizado", async () => {
  reset();
  process.env.ARCA_HOMO_CERT_B64 = Buffer.from(certPem).toString("base64");
  process.env.ARCA_HOMO_KEY_B64 = Buffer.from(keyPem).toString("base64");
  const r = await arca.emitirComprobante(1, { orden_id: 10, importe_total: 5000 });
  assert.equal(r.simulado, false);
  assert.equal(r.cae, "74123456789012");
  assert.equal(r.cbte_nro, 42, "usa el último de ARCA + 1");
  assert.equal(r.cbte_tipo, 11, "Monotributo: factura C");
  assert.equal(r.numero, "0003-00000042");
  const fe = llamadas.find((l) => /FECAESolicitar/.test(l.body)).body;
  assert.match(fe, /<Cuit>20123456786<\/Cuit>/, "factura con el CUIT del taller");
  assert.match(fe, /<Token>TOKEN-X<\/Token><Sign>SIGN-Y<\/Sign>/);
  assert.match(fe, /<CondicionIVAReceptorId>5<\/CondicionIVAReceptorId>/);
  assert.match(fe, /<ImpTotal>5000.00<\/ImpTotal><ImpTotConc>0.00<\/ImpTotConc><ImpNeto>5000.00<\/ImpNeto>/);
  assert.ok(!/<Iva>/.test(fe), "factura C no lleva IVA");
  assert.equal(llamadas.filter((l) => /LoginCms/.test(l.url)).length, 1);
  assert.ok(llamadas.every((l) => /homo/.test(l.url)), "taller HOMO solo toca pruebas");
  await arca.emitirComprobante(1, { orden_id: 11, importe_total: 100 });
  assert.equal(llamadas.filter((l) => /LoginCms/.test(l.url)).length, 1, "no pide otro acceso: ARCA lo rechaza");
  assert.equal(COMP.length, 2);
});

test("emitir real: Responsable Inscripto sale Factura B con IVA discriminado", async () => {
  reset();
  const r = await arca.emitirComprobante(2, { orden_id: 20, importe_total: 12100 });
  assert.equal(r.cbte_tipo, 6);
  const fe = llamadas.find((l) => /FECAESolicitar/.test(l.body)).body;
  assert.match(fe, /<ImpNeto>10000.00<\/ImpNeto>/);
  assert.match(fe, /<Iva><AlicIva><Id>5<\/Id><BaseImp>10000.00<\/BaseImp><Importe>2100.00<\/Importe>/);
  assert.match(fe, /<Cuit>30711111119<\/Cuit>/);
});

test("emitir real: si ARCA rechaza, no se guarda nada y se explica el motivo", async () => {
  reset();
  respuestaFE = envFE("FECAESolicitar", RECHAZADA);
  await assert.rejects(arca.emitirComprobante(1, { orden_id: 30, importe_total: 100 }), (e) => e.statusCode === 422 && /CUIT sin permiso/.test(e.message) && /10016/.test(e.message));
  assert.equal(COMP.length, 0);
});

test("emitir real: faltan datos o certificado -> mensajes claros, sin llamar a ARCA para emitir", async () => {
  reset();
  await assert.rejects(arca.emitirComprobante(3, { orden_id: 40, importe_total: 100 }), (e) => e.statusCode === 409 && /CUIT y el punto de venta/.test(e.message));
  await assert.rejects(arca.emitirComprobante(4, { orden_id: 41, importe_total: 100 }), (e) => e.statusCode === 409 && /producción/.test(e.message));
  assert.equal(llamadas.length, 0);
  await assert.rejects(arca.emitirComprobante(1, { orden_id: 42, importe_total: 0 }), (e) => e.statusCode === 400);
  await assert.rejects(arca.emitirComprobante(1, { orden_id: 43, importe_total: 100, doc_tipo: 96 }), (e) => e.statusCode === 400 && /documento/.test(e.message));
  COMP.push({ taller_id: 1, orden_id: 44, cbte_nro: 1, pto_vta: 3, cae: "74123456789012", estado: "APROBADO" });
  await assert.rejects(arca.emitirComprobante(1, { orden_id: 44, importe_total: 100 }), (e) => e.statusCode === 409 && /ya tiene emitido/.test(e.message));
});

test("si se corta la respuesta de ARCA, no se factura dos veces", async () => {
  const pedidas = () => llamadas.filter((l) => /FECAESolicitar/.test(l.body)).length;
  const hoy = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10).replace(/-/g, "");
  const autorizada = (total, fecha = hoy) => `<ResultGet><DocNro>0</DocNro><CbteFch>${fecha}</CbteFch><ImpTotal>${total}</ImpTotal><CodAutorizacion>75999999999999</CodAutorizacion><FchVto>20270101</FchVto></ResultGet>`;
  const cortar = async () => {
    reset();
    respuestaFE = null;
    await assert.rejects(arca.emitirComprobante(1, { orden_id: 70, importe_total: 5000 }), (e) => e.statusCode === 504 && /así no sale dos veces/.test(e.message));
    assert.equal(COMP.length, 0);
    respuestaFE = envFE("FECAESolicitar", APROBADA);
  };
  // ARCA la había autorizado: se recupera
  await cortar();
  enArca = autorizada("5000");
  const r = await arca.emitirComprobante(1, { orden_id: 70, importe_total: 5000 });
  assert.deepEqual([r.cae, r.cbte_nro, r.simulado, pedidas(), COMP.length, intento], ["75999999999999", 42, false, 1, 1, null]);

  // Lo mismo si lo siguiente que se factura es otra orden: quedan las dos
  await cortar();
  enArca = autorizada("5000");
  await arca.emitirComprobante(1, { orden_id: 71, importe_total: 100 });
  assert.deepEqual(COMP.map((c) => c.orden_id), [70, 71]);
  await assert.rejects(arca.emitirComprobante(1, { orden_id: 70, importe_total: 5000 }), /ya tiene emitido/);

  // No llegó a autorizarla, o ese número es de otro comprobante: se emite normalmente
  for (const arcaTiene of [null, autorizada("77"), autorizada("5000", "20260101")]) {
    await cortar();
    enArca = arcaTiene;
    assert.equal((await arca.emitirComprobante(1, { orden_id: 70, importe_total: 5000 })).cae, "74123456789012");
    assert.deepEqual([COMP.length, intento], [1, null]);
  }
});

test("dos toques seguidos en la misma orden emiten una sola factura", async () => {
  reset();
  const r = await Promise.allSettled([1, 2, 3].map(() => arca.emitirComprobante(1, { orden_id: 80, importe_total: 100 })));
  assert.deepEqual(r.map((x) => x.status), ["fulfilled", "rejected", "rejected"]);
  assert.equal(COMP.length, 1);
});

test("diagnóstico: cada paso informa y nunca muestra claves", async () => {
  reset();
  let pasos = await ws.diagnosticar({ ambiente: "HOMO", cuit: "20123456786", ptoVta: 3, cbteTipo: 11 });
  assert.deepEqual(pasos.map((p) => p.ok), [true, true, true, true]);
  assert.match(pasos[3].detalle, /Último comprobante autorizado: 41/);
  assert.ok(!JSON.stringify(pasos).includes("PRIVATE KEY"));
  delete process.env.ARCA_HOMO_KEY_B64;
  pasos = await ws.diagnosticar({ ambiente: "HOMO", cuit: "20123456786", ptoVta: 3, cbteTipo: 11 });
  assert.equal(pasos.length, 1);
  assert.equal(pasos[0].ok, false);
  assert.match(pasos[0].detalle, /ARCA_HOMO_CERT_B64/);
});

test("si falta el script del PDF, la factura se emite igual (no se pierde)", async () => {
  reset();
  process.env.ARCA_HOMO_CERT_B64 = Buffer.from(certPem).toString("base64");
  process.env.ARCA_HOMO_KEY_B64 = Buffer.from(keyPem).toString("base64");
  sinColumnasPdf = true;
  const r = await arca.emitirComprobante(1, { orden_id: 60, importe_total: 800 });
  assert.equal(r.cae, "74123456789012");
  assert.equal(COMP.length, 1);
  assert.ok(!/fecha_emision/.test(ultimaInsertSql));
  sinColumnasPdf = false;
  const r2 = await arca.emitirComprobante(1, { orden_id: 61, importe_total: 1210, receptor_nombre: "Juan Pérez", detalle: [{ descripcion: "Pastillas", cantidad: 1, subtotal: 700 }, { descripcion: "Mano de obra", cantidad: 1, subtotal: 510 }] });
  const extra = COMP.find((c) => c.orden_id === 61).extra;
  assert.match(String(extra[0]), /^\d{4}-\d{2}-\d{2}$/, "guarda la fecha enviada a ARCA");
  assert.equal(JSON.parse(extra[4]).length, 2, "guarda el detalle");
  await arca.emitirComprobante(1, { orden_id: 62, importe_total: 999, detalle: [{ descripcion: "No suma", cantidad: 1, subtotal: 5 }] });
  assert.equal(JSON.parse(COMP.find((c) => c.orden_id === 62).extra[4]).length, 1, "si el detalle no suma el total, queda una sola línea");
});
