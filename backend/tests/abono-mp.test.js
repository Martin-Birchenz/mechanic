// Abono con Mercado Pago: link de pago, validación de firma, acreditación única y segura.
const path = require("path");
const crypto = require("crypto");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
process.env.FRONTEND_URL = "https://gestocar.mbsoftware.com.ar";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let ABONO, REFS, PAGOS, MPPAGOS;
const reset = () => {
  ABONO = { 4: { monto: 50000, vence: "2026-12-20", activo: 1 } };
  REFS = {}; PAGOS = []; MPPAGOS = {};
};
reset();
const run = async (sql, p = []) => {
  if (/CREATE TABLE/.test(sql)) return [{}];
  if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
  if (/SELECT monto, activo FROM taller_abono/.test(sql)) return [[ABONO[p[0]]]];
  if (/SELECT monto, vence, activo FROM taller_abono/.test(sql)) return [[ABONO[p[0]]]];
  if (/SELECT vence FROM taller_abono/.test(sql)) return [[ABONO[p[0]]]];
  if (/SELECT nombre FROM talleres/.test(sql)) return [[{ nombre: "Fischer" }]];
  if (/INSERT INTO taller_abono_mp/.test(sql)) { REFS[p[0]] = { referencia: p[0], taller_id: p[1], meses: p[2], monto: p[3], estado: "PENDIENTE" }; return [{}]; }
  if (/SELECT \* FROM taller_abono_mp WHERE referencia/.test(sql)) return [[REFS[p[0]]]];
  if (/UPDATE taller_abono_mp SET estado = 'ACREDITADO'/.test(sql)) { REFS[p[1]].estado = "ACREDITADO"; REFS[p[1]].mp = p[0]; return [{}]; }
  if (/INSERT INTO taller_abono_pagos/.test(sql)) { PAGOS.push({ tallerId: p[0], monto: p[2], metodo: p[3], meses: p[4], nuevo: p[6], nota: p[7] }); return [{}]; }
  if (/INSERT INTO taller_abono \(taller_id, monto, vence, activo\)/.test(sql)) { ABONO[p[0]] = { monto: p[1], vence: p[2], activo: 1 }; return [{}]; }
  return [[]];
};
const conn = { beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release() {}, query: run };
const pool = { query: run, execute: async () => [[]], getConnection: async () => conn };
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: pool };

// Mercado Pago simulado
let preferencias = [], pagoMP = {};
const fetchReal = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  if (String(url).startsWith("http://127.0.0.1")) return fetchReal(url, opts);
  const u = String(url);
  if (u.endsWith("/checkout/preferences")) { preferencias.push(JSON.parse(opts.body)); return { ok: true, json: async () => ({ id: "pref1", init_point: "https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref1" }) }; }
  const m = u.match(/\/v1\/payments\/(\d+)/);
  if (m) return pagoMP[m[1]] ? { ok: true, json: async () => pagoMP[m[1]] } : { ok: false, status: 404, json: async () => ({ message: "no existe" }) };
  throw new Error("URL inesperada " + u);
};

const app = require(path.join(BACKEND, "src/app"));
const mp = require(path.join(BACKEND, "src/services/mercadopago.service"));
const tok = (rol = "ADMIN") => jwt.sign({ userId: 7, tallerId: 4, rol, nombre: "D" }, process.env.JWT_SECRET, { expiresIn: "1h" });
const firmar = (dataId, reqId, secreto, ts = "1742505638683") => `ts=${ts},v1=${crypto.createHmac("sha256", secreto).update(`id:${String(dataId).toLowerCase()};request-id:${reqId};ts:${ts};`).digest("hex")}`;

test("firma de Mercado Pago", () => {
  const f = firmar("12345", "req-1", "secreto");
  assert.equal(mp.firmaValida({ xSignature: f, xRequestId: "req-1", dataId: "12345", secreto: "secreto" }), true);
  assert.equal(mp.firmaValida({ xSignature: f, xRequestId: "req-2", dataId: "12345", secreto: "secreto" }), false, "otro request-id");
  assert.equal(mp.firmaValida({ xSignature: f, xRequestId: "req-1", dataId: "99999", secreto: "secreto" }), false, "otro id");
  assert.equal(mp.firmaValida({ xSignature: f, xRequestId: "req-1", dataId: "12345", secreto: "otro" }), false, "otro secreto");
  assert.equal(mp.firmaValida({ xSignature: "basura", xRequestId: "r", dataId: "1", secreto: "s" }), false);
  assert.equal(mp.firmaValida({ xSignature: f, xRequestId: "req-1", dataId: "12345", secreto: "" }), false, "sin secreto no se acepta nada");
  const fMay = firmar("ORD01ABC", "r", "s");
  assert.equal(mp.firmaValida({ xSignature: fMay, xRequestId: "r", dataId: "ORD01ABC", secreto: "s" }), true, "data.id se pasa a minúsculas");
});

test("abono con Mercado Pago: link, aviso firmado y acreditación única", async () => {
  reset();
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  let n = 0;
  const call = async (method, url, body, { rol = "ADMIN", headers = {}, auth = true } = {}) => {
    const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${tok(rol)}` } : {}), "X-Forwarded-For": `172.34.0.${++n}`, ...headers }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    await new Promise((r2) => setTimeout(r2, 40));
    return { status: r.status, body: j };
  };
  try {
    // sin configurar
    delete process.env.MP_ACCESS_TOKEN;
    assert.equal((await call("POST", "/gestion/mi-abono/pagar", { meses: 1 })).status, 503);
    assert.equal((await call("GET", "/gestion/mi-abono")).body.data.mp_disponible, false);
    process.env.MP_ACCESS_TOKEN = "APP_USR-test";
    assert.equal((await call("GET", "/gestion/mi-abono")).body.data.mp_disponible, true);

    // permisos y validaciones
    assert.equal((await call("POST", "/gestion/mi-abono/pagar", { meses: 1 }, { rol: "MECANICO" })).status, 403);
    assert.equal((await call("POST", "/gestion/mi-abono/pagar", { meses: 0 })).status, 400);
    assert.equal((await call("POST", "/gestion/mi-abono/pagar", { meses: 13 })).status, 400);

    // genera el link: 2 meses x 50000 = 100000
    let r = await call("POST", "/gestion/mi-abono/pagar", { meses: 2 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.match(r.body.data.url, /mercadopago\.com/);
    const pref = preferencias[0];
    assert.equal(pref.items[0].unit_price, 100000); assert.equal(pref.items[0].currency_id, "ARS");
    assert.match(pref.external_reference, /^abono-4-[0-9a-f]{16}$/);
    assert.match(pref.notification_url, /\/api\/webhooks\/mercadopago$/);
    const ref = pref.external_reference;

    // aviso: sin secreto configurado, rechaza
    delete process.env.MP_WEBHOOK_SECRET;
    assert.equal((await call("POST", "/webhooks/mercadopago?type=payment&data.id=555", {}, { auth: false })).status, 503);
    process.env.MP_WEBHOOK_SECRET = "clave-secreta";

    // aviso con firma mala: 401 y no pasa nada
    pagoMP["555"] = { status: "approved", external_reference: ref, transaction_amount: 100000 };
    assert.equal((await call("POST", "/webhooks/mercadopago?type=payment&data.id=555", {}, { auth: false, headers: { "x-signature": "ts=1,v1=00", "x-request-id": "r1" } })).status, 401);
    assert.equal(PAGOS.length, 0);

    // aviso bueno pero el pago NO está aprobado: no acredita
    pagoMP["556"] = { status: "pending", external_reference: ref, transaction_amount: 100000 };
    assert.equal((await call("POST", "/webhooks/mercadopago?type=payment&data.id=556", {}, { auth: false, headers: { "x-signature": firmar("556", "r2", "clave-secreta"), "x-request-id": "r2" } })).status, 200);
    assert.equal(PAGOS.length, 0, "pendiente no acredita");

    // aprobado pero por un monto menor: no acredita
    pagoMP["557"] = { status: "approved", external_reference: ref, transaction_amount: 50000 };
    await call("POST", "/webhooks/mercadopago?type=payment&data.id=557", {}, { auth: false, headers: { "x-signature": firmar("557", "r3", "clave-secreta"), "x-request-id": "r3" } });
    assert.equal(PAGOS.length, 0, "monto menor no acredita");

    // aprobado y correcto: acredita 2 meses (20/12 -> 20/02)
    const ok = () => call("POST", "/webhooks/mercadopago?type=payment&data.id=555", {}, { auth: false, headers: { "x-signature": firmar("555", "r4", "clave-secreta"), "x-request-id": "r4" } });
    assert.equal((await ok()).status, 200);
    assert.equal(PAGOS.length, 1);
    assert.equal(PAGOS[0].metodo, "MERCADO_PAGO"); assert.equal(PAGOS[0].meses, 2); assert.equal(PAGOS[0].monto, 100000);
    assert.equal(PAGOS[0].nuevo, "2027-02-20"); assert.equal(PAGOS[0].nota, "MP #555");
    assert.equal(ABONO[4].vence, "2027-02-20");

    // MP reintenta el mismo aviso: no se acredita dos veces
    await ok();
    assert.equal(PAGOS.length, 1, "no duplica");

    // referencia de otro tipo o desconocida: se ignora
    pagoMP["600"] = { status: "approved", external_reference: "pedido-77", transaction_amount: 10 };
    pagoMP["601"] = { status: "approved", external_reference: "abono-4-ffffffffffffffff", transaction_amount: 99999999 };
    for (const id of ["600", "601"]) await call("POST", `/webhooks/mercadopago?type=payment&data.id=${id}`, {}, { auth: false, headers: { "x-signature": firmar(id, "r5", "clave-secreta"), "x-request-id": "r5" } });
    assert.equal(PAGOS.length, 1);
  } finally { server.close(); }
});
