// Cobro de órdenes con el Mercado Pago del propio taller. El taller autoriza a GestoCar una vez (OAuth) y
// la plata entra directo a su cuenta: nunca pasa por la de MB Software.
// Variables de entorno (Render): MP_CLIENT_ID y MP_CLIENT_SECRET de la aplicación, con esta dirección cargada
// en "Redirect URLs":  <URL del backend>/api/webhooks/mercadopago/conexion
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const pool = require("../config/db");
const { JWT_SECRET } = require("../config/env");
const mp = require("./mercadopago.service");

const error = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const DIA = 24 * 3600 * 1000;
const DIAS_LINK = 7;

const disponible = () => Boolean(process.env.MP_CLIENT_ID && process.env.MP_CLIENT_SECRET);
const urlFront = () => (process.env.FRONTEND_URL || "https://gestocar.mbsoftware.com.ar").trim().replace(/\/$/, "");
const volver = (base) => `${base}/api/webhooks/mercadopago/conexion`;

// Claves derivadas: un "state" nunca sirve como sesión y los accesos se guardan cifrados.
// Si cambia JWT_SECRET, los talleres tienen que volver a conectar su cuenta.
const derivar = (uso) => crypto.createHash("sha256").update(`${uso}:${JWT_SECRET}`).digest();
const cifrar = (texto) => {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", derivar("mp-accesos"), iv);
  const datos = Buffer.concat([c.update(String(texto), "utf8"), c.final()]);
  return [iv, c.getAuthTag(), datos].map((b) => b.toString("base64")).join(".");
};
const descifrar = (guardado) => {
  const [iv, tag, datos] = String(guardado).split(".").map((x) => Buffer.from(x, "base64"));
  const d = crypto.createDecipheriv("aes-256-gcm", derivar("mp-accesos"), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(datos), d.final()]).toString("utf8");
};

let listas = false;
async function asegurarTablas() {
  if (listas) return;
  await pool.query(`CREATE TABLE IF NOT EXISTS taller_mercadopago (
    taller_id INT PRIMARY KEY,
    mp_user_id VARCHAR(40) NOT NULL,
    acceso TEXT NOT NULL,
    renovacion TEXT NOT NULL,
    vence DATETIME NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci`);
  await pool.query(`CREATE TABLE IF NOT EXISTS cobros_mp (
    referencia VARCHAR(60) PRIMARY KEY,
    taller_id INT NOT NULL,
    orden_id INT NOT NULL,
    monto DECIMAL(12,2) NOT NULL,
    estado VARCHAR(12) NOT NULL DEFAULT 'PENDIENTE',
    preferencia VARCHAR(80) NULL,
    url VARCHAR(500) NULL,
    vence DATETIME NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_cobros_mp_orden (taller_id, orden_id)
  ) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci`);
  listas = true;
}

const fechaSql = (ms) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");

async function pedirAcceso(datos) {
  return mp.pedir("/oauth/token", {
    method: "POST",
    body: JSON.stringify({ client_id: process.env.MP_CLIENT_ID, client_secret: process.env.MP_CLIENT_SECRET, ...datos }),
  }, null);
}

async function guardarAcceso(tallerId, r) {
  if (!r?.access_token || !r?.refresh_token) throw error(502, "Mercado Pago no devolvió el acceso esperado.");
  await pool.query(
    `INSERT INTO taller_mercadopago (taller_id, mp_user_id, acceso, renovacion, vence) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE mp_user_id = VALUES(mp_user_id), acceso = VALUES(acceso), renovacion = VALUES(renovacion), vence = VALUES(vence)`,
    [tallerId, String(r.user_id || ""), cifrar(r.access_token), cifrar(r.refresh_token), fechaSql(Date.now() + Number(r.expires_in || 0) * 1000)],
  );
  return r.access_token;
}

function urlConexion(tallerId, base) {
  if (!disponible()) throw error(503, "La conexión con Mercado Pago todavía no está habilitada en GestoCar.");
  const state = jwt.sign({ tallerId }, derivar("mp-conexion"), { expiresIn: "15m" });
  const q = new URLSearchParams({ client_id: process.env.MP_CLIENT_ID, response_type: "code", platform_id: "mp", state, redirect_uri: volver(base) });
  return `https://auth.mercadopago.com.ar/authorization?${q}`;
}

async function completarConexion({ code, state, base }) {
  const { tallerId } = jwt.verify(String(state || ""), derivar("mp-conexion"), { algorithms: ["HS256"] });
  await asegurarTablas();
  await guardarAcceso(tallerId, await pedirAcceso({ grant_type: "authorization_code", code: String(code || ""), redirect_uri: volver(base) }));
}

async function conectado(tallerId) {
  if (!disponible()) return false;
  await asegurarTablas();
  const [[fila]] = await pool.query("SELECT taller_id FROM taller_mercadopago WHERE taller_id = ?", [tallerId]);
  return Boolean(fila);
}

async function desconectar(tallerId) {
  await asegurarTablas();
  await pool.query("DELETE FROM taller_mercadopago WHERE taller_id = ?", [tallerId]);
}

// El acceso dura 180 días y su renovación se usa una sola vez: se renueva con un mes de margen y de a una.
const renovando = new Map();
async function acceso(tallerId) {
  await asegurarTablas();
  const [[fila]] = await pool.query("SELECT acceso, renovacion, DATE_FORMAT(vence, '%Y-%m-%dT%H:%i:%sZ') AS vence FROM taller_mercadopago WHERE taller_id = ?", [tallerId]);
  if (!fila) throw error(409, "Primero conectá tu cuenta de Mercado Pago en Mi Taller.");
  const resta = new Date(fila.vence).getTime() - Date.now();
  if (resta > 30 * DIA) return descifrar(fila.acceso);
  if (!renovando.has(tallerId)) {
    renovando.set(tallerId, pedirAcceso({ grant_type: "refresh_token", refresh_token: descifrar(fila.renovacion) })
      .then((r) => guardarAcceso(tallerId, r))
      .finally(() => renovando.delete(tallerId)));
  }
  try {
    return await renovando.get(tallerId);
  } catch (e) {
    if (resta > 0) return descifrar(fila.acceso);
    throw error(409, "La conexión con Mercado Pago venció. Volvé a conectarla en Mi Taller.");
  }
}

const saldoDe = async (db, tallerId, ordenId, bloquear = "") => {
  const [[o]] = await db.query(
    `SELECT o.id, ROUND(o.total_final - COALESCE((SELECT SUM(p.monto) FROM pagos p WHERE p.orden_id = o.id AND p.deleted_at IS NULL), 0), 2) AS saldo
       FROM ordenes_trabajo o WHERE o.id = ? AND o.taller_id = ? AND o.deleted_at IS NULL ${bloquear}`,
    [ordenId, tallerId],
  );
  return o ? Number(o.saldo) : null;
};

const vigente = async (tallerId, ordenId) => {
  const [[c]] = await pool.query(
    "SELECT referencia, monto, preferencia, url FROM cobros_mp WHERE taller_id = ? AND orden_id = ? AND estado = 'PENDIENTE' AND vence > UTC_TIMESTAMP() ORDER BY created_at DESC LIMIT 1",
    [tallerId, ordenId],
  );
  return c || null;
};

// Link por el saldo de la orden. Si ya hay uno vigente por ese monto se reutiliza; si el saldo cambió, el viejo se vence.
async function crearLink(tallerId, ordenId, base) {
  const token = await acceso(tallerId);
  const saldo = await saldoDe(pool, tallerId, ordenId);
  if (saldo === null) throw error(404, "Orden no encontrada.");
  if (!(saldo > 0)) throw error(400, "Esta orden ya está saldada.");
  const previo = await vigente(tallerId, ordenId);
  if (previo && Number(previo.monto) === saldo) return { url: previo.url, monto: saldo };
  if (previo) await vencer(token, previo);

  const [[t]] = await pool.query("SELECT nombre, slug FROM talleres WHERE id = ?", [tallerId]);
  const referencia = `orden-${tallerId}-${ordenId}-${crypto.randomBytes(8).toString("hex")}`;
  const vence = Date.now() + DIAS_LINK * DIA;
  const pref = await mp.crearPreferencia({
    titulo: `${t?.nombre || "Taller"} - Orden N° ${ordenId}`, monto: saldo, referencia, token, vence,
    notificationUrl: `${base}/api/webhooks/mercadopago?cobro=${referencia}`,
    volverUrl: t?.slug ? `${urlFront()}/p/${encodeURIComponent(t.slug)}` : urlFront(),
    resumen: String(t?.nombre || "TALLER").normalize("NFD").replace(/[^\w ]/g, "").trim().slice(0, 13) || "TALLER",
  });
  await pool.query(
    "INSERT INTO cobros_mp (referencia, taller_id, orden_id, monto, preferencia, url, vence) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [referencia, tallerId, ordenId, saldo, pref.id, pref.url, fechaSql(vence)],
  );
  return { url: pref.url, monto: saldo };
}

async function vencer(token, cobro) {
  await mp.pedir(`/checkout/preferences/${encodeURIComponent(cobro.preferencia)}`, {
    method: "PUT", body: JSON.stringify({ expires: true, expiration_date_to: new Date().toISOString() }),
  }, token);
  await pool.query("UPDATE cobros_mp SET estado = 'VENCIDO' WHERE referencia = ?", [cobro.referencia]);
}

// Anota un pago en la orden. El dato sale siempre de Mercado Pago, con el acceso del taller, y no se repite.
async function acreditar(referencia, pago) {
  if (pago?.status !== "approved" || pago.external_reference !== referencia || pago.currency_id !== "ARS") return false;
  const nota = `MP #${pago.id}`;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[c]] = await conn.query("SELECT taller_id, orden_id FROM cobros_mp WHERE referencia = ? FOR UPDATE", [referencia]);
    const [[repetido]] = c ? await conn.query("SELECT id FROM pagos WHERE taller_id = ? AND orden_id = ? AND notas = ? LIMIT 1", [c.taller_id, c.orden_id, nota]) : [[]];
    if (!c || repetido) { await conn.rollback(); return false; }
    // Se anota lo que entró aunque supere el saldo: la plata ya está en la cuenta del taller.
    await conn.query("INSERT INTO pagos (taller_id, orden_id, monto, metodo_pago, notas) VALUES (?, ?, ?, 'MERCADO_PAGO', ?)", [c.taller_id, c.orden_id, Number(pago.transaction_amount), nota]);
    await conn.query("UPDATE cobros_mp SET estado = 'ACREDITADO' WHERE referencia = ?", [referencia]);
    await conn.commit();
    return true;
  } catch (e) {
    try { await conn.rollback(); } catch { /* sin transacción */ }
    throw e;
  } finally { conn.release(); }
}

// Aviso de Mercado Pago.
async function recibirAviso(referencia, paymentId) {
  await asegurarTablas();
  const [[c]] = await pool.query("SELECT taller_id FROM cobros_mp WHERE referencia = ?", [referencia]);
  if (!c) return false;
  return acreditar(referencia, await mp.obtenerPago(paymentId, await acceso(c.taller_id)));
}

// Estado del cobro de una orden. Si hay un link pendiente, le pregunta a Mercado Pago: así se acredita
// aunque el aviso automático no haya llegado.
async function estadoOrden(tallerId, ordenId) {
  if (!(await conectado(tallerId))) return { disponible: disponible(), conectado: false, link: null, acreditado: false };
  const c = await vigente(tallerId, ordenId);
  let acreditado = false;
  if (c) {
    const r = await mp.pedir(`/v1/payments/search?external_reference=${encodeURIComponent(c.referencia)}&status=approved`, {}, await acceso(tallerId));
    for (const p of r.results || []) if (await acreditar(c.referencia, p)) acreditado = true;
  }
  const saldo = await saldoDe(pool, tallerId, ordenId);
  const link = c && !acreditado && Number(c.monto) === saldo ? { url: c.url, monto: saldo } : null;
  return { disponible: true, conectado: true, link, acreditado };
}

module.exports = { disponible, conectado, desconectar, urlConexion, completarConexion, crearLink, recibirAviso, estadoOrden, urlFront, cifrar, descifrar };
