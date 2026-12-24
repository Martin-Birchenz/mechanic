// Notas de crédito: anulan una factura una sola vez, con el mismo CUIT, y liberan la orden. ARCA simulado.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("child_process");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.ARCA_SIMULAR;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let AMBIENTE, COMP, ARCA, pedidos, intento, corte;
const FACTURA = { id: 7, taller_id: 4, orden_id: 10, venta_mostrador_id: null, cbte_tipo: 6, pto_vta: 3, cbte_nro: 42, doc_tipo: 96, doc_nro: "20111222", importe_total: "12100.00", importe_neto: "10000.00", importe_iva: "2100.00", cae: "74123456789012", cae_vto: "20261224", estado: "APROBADO", fecha_emision: "2026-12-20", receptor_nombre: "Ana", receptor_cond_iva: 5, detalle: null };
const reset = () => {
  AMBIENTE = "PROD"; pedidos = []; intento = null; corte = false;
  COMP = [{ ...FACTURA }];
  ARCA = { "6-42": { cae: FACTURA.cae, caeVto: "20261224", fecha: "20261220", total: 12100, asociados: [] } };
};
const vigentes = () => COMP.filter((c) => c.estado === "APROBADO" || AMBIENTE !== "PROD");
const query = async (sql, p = []) => {
  if (/FROM arca_intentos/.test(sql)) { const era = intento; if (/^DELETE/.test(sql)) intento = null; return [era ? [{ emision: era }] : []]; }
  if (/INTO arca_intentos/.test(sql)) { intento = p[1]; return [{}]; }
  if (/FROM talleres/.test(sql) && !/comprobantes_arca/.test(sql)) return [[{ id: 4, nombre: "F", cuit: "20-12345678-6", condicion_iva: "RESPONSABLE_INSCRIPTO", pto_vta: 3, arca_ambiente: AMBIENTE }]];
  if (/SELECT cbte_tipo, pto_vta, cbte_nro FROM comprobantes_arca/.test(sql)) return [COMP.filter((c) => c.orden_id === p[1] && c.id < p[2] && c.cbte_tipo === 6).slice(-1)];
  if (/SELECT \* FROM comprobantes_arca WHERE id/.test(sql)) return [COMP.filter((c) => c.id === p[0] && c.taller_id === p[1])];
  if (/WHERE taller_id = \? AND orden_id = \?/.test(sql)) return [vigentes().filter((c) => c.taller_id === p[0] && c.orden_id === p[1]).slice(-1)];
  if (/AS con_nota/.test(sql)) return [[...COMP].reverse().map((c) => ({ ...c, fecha: "2026-12-20", con_nota: COMP.some((n) => n.id > c.id && n.cbte_tipo === 8) ? 1 : 0 }))];
  if (/INSERT INTO comprobantes_arca/.test(sql)) {
    const cols = sql.match(/\(([^)]+)\)/)[1].split(", ");
    COMP.push({ id: 100 + COMP.length, ...Object.fromEntries(cols.map((c, i) => [c, p[i]])) });
    return [{ insertId: COMP.at(-1).id }];
  }
  return [[]];
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { query, execute: query } };
const ws = require(path.join(BACKEND, "src/services/arca.ws"));
const solicitarReal = ws.solicitarCAE, consultarReal = ws.consultarComprobante;
ws.consultarComprobante = async (a) => ARCA[`${a.cbteTipo}-${a.cbteNro}`] || null;
ws.ultimoAutorizado = async ({ cbteTipo }) => Math.max(0, ...Object.keys(ARCA).filter((k) => k.startsWith(`${cbteTipo}-`)).map((k) => Number(k.split("-")[1])));
ws.solicitarCAE = async (a) => { pedidos.push(a); if (corte) throw Object.assign(new Error("Sin conexión."), { statusCode: 504 }); return { aprobado: true, cae: "75000000000001", caeVto: "20270101", observaciones: [], errores: [] }; };
const app = require(path.join(BACKEND, "src/app"));

let n = 0;
async function call(method, url, rol = "ADMIN", tallerId = 4) {
  const token = jwt.sign({ userId: 7, tallerId, rol, nombre: "G" }, process.env.JWT_SECRET, { expiresIn: "1h" });
  const server = app.listen(0);
  try {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/gestion${url}`, { method, headers: { Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.60.0.${++n}` } });
    return { status: r.status, body: await r.json() };
  } finally { server.close(); }
}
const anular = (...a) => call("POST", "/comprobantes/7/nota-credito", ...a);

test("anula la factura entera, asociada a la original, y libera la orden", async () => {
  reset();
  const r = await anular();
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const p = pedidos[0];
  assert.deepEqual([p.ambiente, p.cbteTipo, p.cbteNro, Number(p.total), Number(p.iva), p.docNro], ["PROD", 8, 1, 12100, 2100, "20111222"]);
  assert.deepEqual(p.asociado, { tipo: 6, ptoVta: 3, nro: 42, fecha: "20261220" });
  const arca = require(path.join(BACKEND, "src/services/arca.service"));
  assert.equal(await arca.obtenerComprobanteDeOrden(4, 10), null, "la orden se puede volver a facturar");
  assert.equal((await anular()).status, 409, "no se anula dos veces");
  assert.equal(pedidos.length, 1);
});

test("no anula lo que no corresponde", async () => {
  reset();
  assert.equal((await anular("MECANICO")).status, 403);
  assert.equal((await anular("ADMIN", 9)).status, 404, "factura de otro taller");
  ARCA["6-42"].cae = "70000000000000";
  assert.equal((await anular()).status, 409, "ARCA tiene otra factura con ese número");
  ARCA = {};
  assert.equal((await anular()).status, 409, "ARCA no la tiene");
  reset(); COMP[0].estado = "PRUEBA";
  assert.equal((await anular()).status, 409, "una de prueba no se anula en producción");
  reset(); COMP[0].cbte_tipo = 8;
  assert.equal((await anular()).status, 400, "una nota no se anula");
  assert.equal(pedidos.length, 0); assert.equal(COMP.length, 1);
});

test("dos toques seguidos emiten una sola; un intento cortado se recupera", async () => {
  reset();
  const estados = (await Promise.all([anular(), anular()])).map((r) => r.status).sort();
  assert.deepEqual(estados, [201, 409]); assert.equal(pedidos.length, 1);
  reset();
  corte = true;
  const cortada = await anular();
  assert.equal(cortada.status, 504); assert.match(cortada.body.message, /así no sale dos veces/); assert.equal(COMP.length, 1);
  corte = false;
  const { fecha } = pedidos[0];
  ARCA["8-1"] = { cae: "75555555555555", caeVto: "20270101", fecha: fecha.replace(/-/g, ""), total: 12100, docNro: "20111222", asociados: [{ tipo: 6, ptoVta: 3, nro: 42 }] };
  // Aunque otro sistema haya emitido después, se busca el número que quedó sin respuesta
  ARCA["8-2"] = { ...ARCA["8-1"], cae: "76666666666666", asociados: [] };
  const r = await anular();
  assert.equal(r.status, 201); assert.equal(pedidos.length, 1, "no emite otra");
  assert.deepEqual([r.body.data.cbte_nro, r.body.data.cae, COMP.at(-1).fecha_emision, intento], [1, "75555555555555", fecha, null]);
});

test("listado del mes: marca anuladas y pruebas", async () => {
  reset();
  await anular();
  let r = await call("GET", "/comprobantes?mes=2026-12");
  assert.deepEqual(r.body.data.map((c) => [c.es_nota, c.anulada, c.puede_anular, c.prueba]), [[true, false, false, false], [false, true, false, false]]);
  assert.equal((await call("GET", "/comprobantes?mes=2026-13")).status, 400);
  assert.equal((await call("GET", "/comprobantes?mes=2026-12", "MECANICO")).status, 403);
  AMBIENTE = "HOMO";
  r = await call("GET", "/comprobantes?mes=2026-12");
  assert.ok(r.body.data.every((c) => c.prueba));
});

test("XML: la nota informa el comprobante asociado y la consulta lee la respuesta de ARCA", async () => {
  const enviados = [];
  process.env.ARCA_HOMO_CERT_B64 = process.env.ARCA_HOMO_KEY_B64 = "";
  const forge = require(path.join(BACKEND, "node_modules/node-forge"));
  const k = forge.pki.rsa.generateKeyPair(1024), c = forge.pki.createCertificate();
  c.publicKey = k.publicKey; c.serialNumber = "01"; c.validity.notBefore = new Date(Date.now() - 1e6); c.validity.notAfter = new Date(Date.now() + 1e9);
  c.setSubject([{ name: "commonName", value: "t" }]); c.setIssuer([{ name: "commonName", value: "t" }]); c.sign(k.privateKey, forge.md.sha256.create());
  const credPropia = { cert: forge.pki.certificateToPem(c), key: forge.pki.privateKeyToPem(k.privateKey) };
  const env = (m, x) => ({ status: 200, texto: `<s:Envelope xmlns:s="s"><s:Body><${m}Response><${m}Result>${x}</${m}Result></${m}Response></s:Body></s:Envelope>` });
  ws.usarTransporte(async (url, { body }) => {
    enviados.push(body);
    if (/LoginCms/.test(url)) return { status: 200, texto: `<s:Envelope xmlns:s="s"><s:Body><loginCmsResponse><loginCmsReturn>${`<loginTicketResponse><header><expirationTime>${new Date(Date.now() + 9e6).toISOString()}</expirationTime></header><credentials><token>T</token><sign>S</sign></credentials></loginTicketResponse>`.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</loginCmsReturn></loginCmsResponse></s:Body></s:Envelope>` };
    if (/<CbteNro>99</.test(body)) return env("FECompConsultar", "<Errors><Err><Code>602</Code><Msg>No existen datos</Msg></Err></Errors>");
    if (/FECompConsultar/.test(body)) return env("FECompConsultar", "<ResultGet><CodAutorizacion>75000000000001</CodAutorizacion><FchVto>20270101</FchVto><CbteFch>20261222</CbteFch><ImpTotal>12100</ImpTotal><CbtesAsoc><CbteAsoc><Tipo>6</Tipo><PtoVta>3</PtoVta><Nro>42</Nro></CbteAsoc></CbtesAsoc></ResultGet>");
    return env("FECAESolicitar", "<FeDetResp><FECAEDetResponse><Resultado>A</Resultado><CAE>75000000000001</CAE><CAEFchVto>20270101</CAEFchVto></FECAEDetResponse></FeDetResp>");
  });
  const base = { ambiente: "HOMO", cuit: "20-12345678-6", ptoVta: 3, credPropia };
  await solicitarReal({ ...base, cbteTipo: 8, docTipo: 99, docNro: "0", cbteNro: 1, fecha: "2026-12-23", total: 121, neto: 100, iva: 21, condIvaReceptor: 5, asociado: { tipo: 6, ptoVta: 3, nro: 42, fecha: "20261220" } });
  // El orden importa: el esquema de ARCA exige CbtesAsoc entre la condición del receptor y el IVA.
  assert.match(enviados.at(-1), /<\/CondicionIVAReceptorId><CbtesAsoc><CbteAsoc><Tipo>6<\/Tipo><PtoVta>3<\/PtoVta><Nro>42<\/Nro><Cuit>20123456786<\/Cuit><CbteFch>20261220<\/CbteFch><\/CbteAsoc><\/CbtesAsoc><Iva>/);
  assert.deepEqual(await consultarReal({ ...base, cbteTipo: 8, cbteNro: 1 }), { cae: "75000000000001", caeVto: "20270101", fecha: "20261222", total: 12100, docNro: "0", asociados: [{ tipo: 6, ptoVta: 3, nro: 42 }] });
  assert.equal(await consultarReal({ ...base, cbteTipo: 8, cbteNro: 99 }), null);
});

test("PDF de la nota de crédito", async () => {
  reset();
  await anular();
  const { buffer, nombre } = await require(path.join(BACKEND, "src/services/factura-pdf.service")).generarPdf(4, COMP.at(-1).id);
  assert.equal(nombre, "Nota de credito B 0003-00000001.pdf");
  if (process.env.GUARDAR_PDF) require("fs").writeFileSync(process.env.GUARDAR_PDF, buffer);
  const r = spawnSync("pdftotext", ["-layout", "-", "-"], { input: buffer });
  if (r.error) return;
  for (const t of ["NOTA DE CRÉDITO", "COD. 008", "Comprobante asociado: Factura B 0003-00000042"]) assert.ok(r.stdout.toString().includes(t), t);
});
