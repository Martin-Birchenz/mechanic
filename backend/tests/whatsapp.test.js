// WhatsApp automático (Meta Cloud API) con la red y la base simuladas.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");

const recordatorios = [
  { id: 1, telefono: "0341 155123456", cliente_nombre: "Ana", taller_nombre: "Taller Sur", patente: "AB123CD", marca: "Fiat", modelo: "Cronos", motivo: "Cambio de aceite", enviado: null, contactado: 0 },
  { id: 2, telefono: "sin dato", cliente_nombre: "Beto", taller_nombre: "Taller Sur", patente: "AA111AA", enviado: null, contactado: 0 },
];
const fakePool = {
  async query(sql, params) {
    if (/FROM recordatorios_service r/.test(sql)) return [recordatorios.filter((r) => !r.enviado)];
    if (/SET whatsapp_enviado_at = NOW\(\)/.test(sql)) {
      const r = recordatorios.find((x) => x.id === params[0] && !x.enviado);
      if (r) r.enviado = true;
      return [{ affectedRows: r ? 1 : 0 }];
    }
    if (/SET contactado = 1/.test(sql)) { recordatorios.find((x) => x.id === params[0]).contactado = 1; return [{}]; }
    return [[]];
  },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const wa = require(path.join(BACKEND, "src/services/whatsapp.service"));

const enviados = [];
global.fetch = async (url, opts) => {
  const body = JSON.parse(opts.body);
  enviados.push({ url, body, auth: opts.headers.Authorization });
  return { ok: true, status: 200, json: async () => ({ messages: [{ id: "wamid.1" }] }) };
};

test("celulares argentinos a formato WhatsApp", () => {
  assert.equal(wa.normalizarCelular("341 5123456"), "5493415123456");
  assert.equal(wa.normalizarCelular("+54 9 11 2345-6789"), "5491123456789");
  assert.equal(wa.normalizarCelular("011 2345 6789"), "5491123456789");
  assert.equal(wa.normalizarCelular("0341 15-512-3456"), "5493415123456");
  assert.equal(wa.normalizarCelular("011 15 2345 6789"), "5491123456789");
  assert.equal(wa.normalizarCelular("02965 15 123456"), "5492965123456");
  assert.equal(wa.normalizarCelular("123"), null);
  assert.equal(wa.normalizarCelular(""), null);
});

test("sin configurar no envía nada", async () => {
  delete process.env.WHATSAPP_TOKEN;
  const r = await wa.avisarAutoListo({ orden: { id: 1, cliente_telefono: "3415123456" }, tallerNombre: "X", linkSeguimiento: "l" });
  assert.equal(r.enviado, false);
  assert.equal(enviados.length, 0);
});

test("auto listo: manda la plantilla con los datos de la orden", async () => {
  process.env.WHATSAPP_TOKEN = "tok";
  process.env.WHATSAPP_PHONE_NUMBER_ID = "999";
  const r = await wa.avisarAutoListo({
    orden: { id: 7, cliente_nombre: "Ana", cliente_telefono: "3415123456", marca: "Fiat", modelo: "Cronos", patente: "AB123CD" },
    tallerNombre: "Taller Sur",
    linkSeguimiento: "https://app/p/sur/seguimiento/abc",
  });
  assert.equal(r.enviado, true);
  const e = enviados.at(-1);
  assert.match(e.url, /\/999\/messages$/);
  assert.equal(e.auth, "Bearer tok");
  assert.equal(e.body.to, "5493415123456");
  assert.equal(e.body.template.name, "auto_listo");
  assert.deepEqual(e.body.template.components[0].parameters.map((p) => p.text), ["Ana", "Fiat Cronos", "AB123CD", "Taller Sur", "https://app/p/sur/seguimiento/abc"]);
});

test("auto listo: si Meta falla, no tira error", async () => {
  const fetchOk = global.fetch;
  global.fetch = async () => { throw new Error("sin internet"); };
  const r = await wa.avisarAutoListo({ orden: { id: 8, cliente_telefono: "3415123456" }, tallerNombre: "X", linkSeguimiento: "l" });
  assert.equal(r.enviado, false);
  global.fetch = fetchOk;
});

test("recordatorios: cada uno se manda una sola vez", async () => {
  enviados.length = 0;
  const a = await wa.enviarRecordatoriosPendientes();
  assert.equal(a.enviados, 1, "el de celular inválido no se manda");
  assert.equal(enviados[0].body.template.name, "recordatorio_service");
  assert.equal(recordatorios[0].contactado, 1);
  assert.equal(recordatorios[1].contactado, 0, "queda para contactar a mano");
  const b = await wa.enviarRecordatoriosPendientes();
  assert.equal(b.enviados, 0);
  assert.equal(enviados.length, 1);
});
