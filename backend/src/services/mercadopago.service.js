// Mercado Pago (Checkout Pro). Sin `token` usa la cuenta de MB Software (abono del sistema);
// con `token`, la del taller (ver mp-taller.service.js).
// Variables de entorno (Render):
//   MP_ACCESS_TOKEN     token de producción de la cuenta de MB Software
//   MP_WEBHOOK_SECRET   "clave secreta" de Webhooks de la aplicación (para validar que el aviso es de MP)
//   PUBLIC_API_URL      (opcional) URL pública de este backend; si falta se deduce del pedido
const crypto = require("crypto");

const API = "https://api.mercadopago.com";

const configurado = () => Boolean(process.env.MP_ACCESS_TOKEN);

// token null: pedido sin autorización (solo /oauth/token).
async function pedir(path, opciones = {}, token = process.env.MP_ACCESS_TOKEN) {
  const r = await fetch(`${API}${path}`, {
    ...opciones,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), "Content-Type": "application/json", ...(opciones.headers || {}) },
  });
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(cuerpo?.message || `Mercado Pago respondió ${r.status}`);
    e.statusCode = 502;
    throw e;
  }
  return cuerpo;
}

// Crea el link de pago. Devuelve { url, id }.
async function crearPreferencia({ titulo, monto, referencia, notificationUrl, volverUrl, token, vence, resumen = "GESTOCAR" }) {
  const pref = await pedir("/checkout/preferences", {
    method: "POST",
    body: JSON.stringify({
      items: [{ title: titulo, quantity: 1, unit_price: Number(monto), currency_id: "ARS" }],
      external_reference: referencia,
      notification_url: notificationUrl,
      back_urls: { success: volverUrl, pending: volverUrl, failure: volverUrl },
      auto_return: "approved",
      statement_descriptor: resumen,
      ...(vence ? { expires: true, expiration_date_to: new Date(vence).toISOString() } : {}),
    }),
  }, token);
  return { url: pref.init_point, id: pref.id };
}

const obtenerPago = (id, token) => pedir(`/v1/payments/${encodeURIComponent(id)}`, {}, token);

// Valida la firma del aviso (x-signature): HMAC-SHA256 de "id:<data.id en minúsculas>;request-id:<x-request-id>;ts:<ts>;"
function firmaValida({ xSignature, xRequestId, dataId, secreto = process.env.MP_WEBHOOK_SECRET }) {
  if (!secreto || !xSignature || !dataId) return false;
  const partes = Object.fromEntries(
    String(xSignature).split(",").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    }),
  );
  if (!partes.ts || !partes.v1) return false;
  const manifiesto = `id:${String(dataId).toLowerCase()};request-id:${xRequestId || ""};ts:${partes.ts};`;
  const esperada = crypto.createHmac("sha256", secreto).update(manifiesto).digest("hex");
  const a = Buffer.from(esperada);
  const b = Buffer.from(partes.v1);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { pedir, configurado, crearPreferencia, obtenerPago, firmaValida };
