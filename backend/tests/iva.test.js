// IVA: los precios incluyen IVA; el Responsable Inscripto lo discrimina (Factura A/B), el resto no.
process.env.ARCA_SIMULAR = "true";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "x".repeat(48);
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
const { desglosarIva, discriminaIva, ALICUOTA_IVA } = require(path.join(BACKEND, "src/utils/iva"));

test("desglose de IVA a centavos", () => {
  assert.equal(ALICUOTA_IVA, 21);
  assert.deepEqual(desglosarIva(121), { neto: 100, iva: 21, total: 121 });
  assert.deepEqual(desglosarIva(100), { neto: 82.64, iva: 17.36, total: 100 });
  assert.deepEqual(desglosarIva(0), { neto: 0, iva: 0, total: 0 });
  assert.deepEqual(desglosarIva(185000), { neto: 152892.56, iva: 32107.44, total: 185000 });
  // neto + IVA siempre da exactamente el total, sin centavos perdidos
  for (let t = 0.01; t < 2000; t += 7.37) {
    const d = desglosarIva(t);
    assert.equal(Math.round((d.neto + d.iva) * 100), Math.round(d.total * 100), `total ${t}`);
    assert.ok(d.neto <= d.total && d.iva >= 0);
  }
  assert.equal(discriminaIva("RESPONSABLE_INSCRIPTO"), true);
  assert.equal(discriminaIva("responsable_inscripto"), true);
  for (const c of ["MONOTRIBUTO", "EXENTO", "MONO", "", null, undefined]) assert.equal(discriminaIva(c), false, String(c));
});

const talleres = {
  1: { id: 1, nombre: "RI", cuit: "20111111111", condicion_iva: "RESPONSABLE_INSCRIPTO", pto_vta: 1, arca_ambiente: "HOMO", arca_cert_pem: "C", arca_key_pem: "K" },
  2: { id: 2, nombre: "Mono", cuit: "20222222222", condicion_iva: "MONOTRIBUTO", pto_vta: 1, arca_ambiente: "HOMO", arca_cert_pem: "C", arca_key_pem: "K" },
};
const inserts = [];
const fakePool = {
  async query(sql, params = []) {
    if (/SELECT id, nombre, cuit, condicion_iva/.test(sql)) return [[talleres[params[0]]]];
    if (/COALESCE\(MAX\(cbte_nro\), 0\)/.test(sql)) return [[{ ultimo_nro: 0 }]];
    if (/INSERT INTO comprobantes_arca/.test(sql)) { inserts.push(params); return [{ insertId: inserts.length }]; }
    return [[]];
  },
  async execute() { return [[]]; },
  async getConnection() { return { release() {}, query: async () => [[]] }; },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const arca = require(path.join(BACKEND, "src/services/arca.service"));

test("factura de prueba: neto e IVA según condición y tipo de comprobante", async () => {
  const emitir = async (tallerId, extra) => {
    inserts.length = 0;
    await arca.emitirComprobante(tallerId, { importe_total: 121000, ...extra });
    return { neto: Number(inserts[0][9]), iva: Number(inserts[0][10]), total: Number(inserts[0][8]) };
  };
  assert.deepEqual(await emitir(1, { cbte_tipo: 1 }), { neto: 100000, iva: 21000, total: 121000 }, "RI + Factura A discrimina");
  assert.deepEqual(await emitir(1, { cbte_tipo: 6 }), { neto: 100000, iva: 21000, total: 121000 }, "RI + Factura B discrimina");
  assert.deepEqual(await emitir(1, { cbte_tipo: 11 }), { neto: 121000, iva: 0, total: 121000 }, "Factura C no discrimina");
  assert.deepEqual(await emitir(2, { cbte_tipo: 11 }), { neto: 121000, iva: 0, total: 121000 }, "Monotributo no discrimina");
  assert.deepEqual(await emitir(2, { cbte_tipo: 1 }), { neto: 121000, iva: 0, total: 121000 }, "Monotributo nunca discrimina");
  assert.deepEqual(await emitir(1, { cbte_tipo: 1, importe_neto: 90000, importe_iva: 31000 }), { neto: 90000, iva: 31000, total: 121000 }, "valores explícitos se respetan");
});
