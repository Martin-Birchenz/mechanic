// Pago del abono con Mercado Pago: el admin del taller genera su link y, cuando MP avisa que el
// pago fue aprobado, el abono se acredita solo (sin intervención de nadie).
const crypto = require("crypto");
const pool = require("../config/db");
const mp = require("../services/mercadopago.service");
const abono = require("./abono.controller");

const err = (status, message) => Object.assign(new Error(message), { statusCode: status });

let lista = false;
async function asegurarTablaMp() {
  if (lista) return;
  await abono.asegurarTablas();
  await pool.query(`CREATE TABLE IF NOT EXISTS taller_abono_mp (
    referencia VARCHAR(60) PRIMARY KEY,
    taller_id INT NOT NULL,
    meses INT NOT NULL,
    monto DECIMAL(12,2) NOT NULL,
    estado VARCHAR(12) NOT NULL DEFAULT 'PENDIENTE',
    mp_payment_id VARCHAR(40) NULL UNIQUE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_abono_mp_taller (taller_id)
  ) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci`);
  lista = true;
}

const urlPublica = (req) => (process.env.PUBLIC_API_URL || `${req.get("x-forwarded-proto") || req.protocol}://${req.get("host")}`).replace(/\/$/, "");
const urlFront = () => (process.env.FRONTEND_URL || "https://gestocar.mbsoftware.com.ar").trim().replace(/\/$/, "");

// POST /gestion/mi-abono/pagar  { meses }  -> { url }
async function pagar(req, res, next) {
  try {
    if (!mp.configurado()) throw err(503, "El pago con Mercado Pago todavía no está habilitado. Coordiná el pago con MB Software.");
    await asegurarTablaMp();
    const meses = Number(req.body?.meses ?? 1);
    if (!Number.isInteger(meses) || meses < 1 || meses > 12) throw err(400, "Elegí entre 1 y 12 meses.");
    const [[a]] = await pool.query("SELECT monto, activo FROM taller_abono WHERE taller_id = ?", [req.tallerId]);
    const mensual = Number(a?.monto || 0);
    if (!a || !Number(a.activo) || mensual <= 0) throw err(400, "Todavía no tenés un abono cargado. Avisale a MB Software.");
    const [[t]] = await pool.query("SELECT nombre FROM talleres WHERE id = ?", [req.tallerId]);
    const total = Math.round(mensual * meses * 100) / 100;
    const referencia = `abono-${req.tallerId}-${crypto.randomBytes(8).toString("hex")}`;
    await pool.query("INSERT INTO taller_abono_mp (referencia, taller_id, meses, monto) VALUES (?, ?, ?, ?)", [referencia, req.tallerId, meses, total]);
    const pref = await mp.crearPreferencia({
      titulo: `Abono GestoCar - ${t?.nombre || "taller"} (${meses} ${meses === 1 ? "mes" : "meses"})`,
      monto: total,
      referencia,
      notificationUrl: `${urlPublica(req)}/api/webhooks/mercadopago`,
      volverUrl: `${urlFront()}/admin/ordenes?abono=volvio`,
    });
    res.json({ status: "success", data: { url: pref.url } });
  } catch (e) { next(e); }
}

// POST /webhooks/mercadopago?data.id=...&type=payment  (público; se valida la firma y se consulta el pago a MP)
async function webhook(req, res) {
  const dataId = req.query["data.id"] || req.body?.data?.id;
  const tipo = req.query.type || req.query.topic || req.body?.type;
  if (!process.env.MP_WEBHOOK_SECRET) return res.status(503).json({ ok: false });
  if (!mp.firmaValida({ xSignature: req.get("x-signature"), xRequestId: req.get("x-request-id"), dataId: req.query["data.id"] || "" })) {
    return res.status(401).json({ ok: false });
  }
  res.status(200).json({ ok: true }); // MP reintenta si tardamos: respondemos ya y acreditamos después
  if (tipo !== "payment" || !dataId) return;
  try {
    const cobro = String(req.query.cobro || "");
    if (cobro) await require("../services/mp-taller.service").recibirAviso(cobro, String(dataId));
    else await acreditar(String(dataId));
  } catch (e) {
    console.error("[MP] No se pudo acreditar el pago", dataId, e.message);
  }
}

async function acreditar(paymentId) {
  await asegurarTablaMp();
  const pago = await mp.obtenerPago(paymentId); // el estado real se pregunta a MP, no se confía en el aviso
  if (pago?.status !== "approved") return "no_aprobado";
  const referencia = String(pago.external_reference || "");
  if (!referencia.startsWith("abono-")) return "otra_referencia";
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[fila]] = await conn.query("SELECT * FROM taller_abono_mp WHERE referencia = ? FOR UPDATE", [referencia]);
    if (!fila) { await conn.rollback(); return "desconocida"; }
    if (fila.estado === "ACREDITADO") { await conn.rollback(); return "ya_acreditado"; }
    if (Number(pago.transaction_amount) + 0.009 < Number(fila.monto)) { await conn.rollback(); return "monto_menor"; }
    await abono.aplicarPago(conn, {
      tallerId: fila.taller_id, monto: Number(fila.monto), metodo: "MERCADO_PAGO", fecha: abono.hoyAR(),
      meses: fila.meses, nota: `MP #${paymentId}`,
    });
    await conn.query("UPDATE taller_abono_mp SET estado = 'ACREDITADO', mp_payment_id = ? WHERE referencia = ?", [String(paymentId), referencia]);
    await conn.commit();
    return "acreditado";
  } catch (e) {
    try { await conn.rollback(); } catch { /* sin transacción */ }
    throw e;
  } finally { conn.release(); }
}

module.exports = { pagar, webhook, acreditar };
