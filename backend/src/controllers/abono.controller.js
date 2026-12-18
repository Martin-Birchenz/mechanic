// Abono mensual de cada taller (lo que le pagan a MB Software por el sistema).
// Se cobra por fuera (transferencia / efectivo); acá se registra cada pago y se avisa cuando vence.
// El sistema NUNCA bloquea al taller por falta de pago: solo avisa.
const pool = require("../config/db");

const err = (status, message) => Object.assign(new Error(message), { statusCode: status });
const METODOS = ["TRANSFERENCIA", "EFECTIVO", "MERCADO_PAGO", "OTRO"];
const DIAS_AVISO = 5;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

let tablasListas = false;
async function asegurarTablas() {
  if (tablasListas) return;
  await pool.query(`CREATE TABLE IF NOT EXISTS taller_abono (
    taller_id INT PRIMARY KEY,
    monto DECIMAL(12,2) NOT NULL DEFAULT 0,
    vence DATE NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    notas VARCHAR(300) NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci`);
  await pool.query(`CREATE TABLE IF NOT EXISTS taller_abono_pagos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    taller_id INT NOT NULL,
    fecha DATE NOT NULL,
    monto DECIMAL(12,2) NOT NULL,
    metodo VARCHAR(20) NOT NULL DEFAULT 'TRANSFERENCIA',
    meses INT NOT NULL DEFAULT 1,
    vence_anterior DATE NULL,
    vence_nuevo DATE NOT NULL,
    nota VARCHAR(200) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_abono_pagos (taller_id, fecha)
  ) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci`);
  tablasListas = true;
}

// "Hoy" en Argentina (el servidor corre en UTC).
const hoyAR = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Cordoba" }).format(new Date());
const soloFecha = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v ? String(v).slice(0, 10) : null);
const aDias = (f) => Math.round(Date.parse(`${f}T00:00:00Z`) / 86400000);

function sumarMeses(fecha, meses) {
  const [y, m, d] = fecha.split("-").map(Number);
  const total = m - 1 + meses;
  const y2 = y + Math.floor(total / 12);
  const m2 = ((total % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(y2, m2 + 1, 0)).getUTCDate();
  return `${y2}-${String(m2 + 1).padStart(2, "0")}-${String(Math.min(d, ultimo)).padStart(2, "0")}`;
}

function calcularEstado(fila, hoy = hoyAR()) {
  const vence = soloFecha(fila?.vence);
  if (!fila || !Number(fila.activo) || !vence) return { estado: "SIN_ABONO", vence: null, dias: null };
  const dias = aDias(vence) - aDias(hoy);
  const estado = dias < 0 ? "VENCIDO" : dias <= DIAS_AVISO ? "POR_VENCER" : "AL_DIA";
  return { estado, vence, dias };
}

// Registra un pago del abono y corre el vencimiento. `db` puede ser el pool o una conexión con transacción.
async function aplicarPago(db, { tallerId, monto, metodo, fecha, meses, nota }) {
  const [[a]] = await db.query("SELECT vence FROM taller_abono WHERE taller_id = ?", [tallerId]);
  const anterior = soloFecha(a?.vence);
  const nuevo = sumarMeses(anterior || fecha, meses);
  await db.query(
    "INSERT INTO taller_abono_pagos (taller_id, fecha, monto, metodo, meses, vence_anterior, vence_nuevo, nota) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [tallerId, fecha, monto, metodo, meses, anterior, nuevo, nota ? String(nota).slice(0, 200) : null],
  );
  await db.query(
    `INSERT INTO taller_abono (taller_id, monto, vence, activo) VALUES (?, ?, ?, 1)
     ON DUPLICATE KEY UPDATE vence = VALUES(vence), activo = 1`,
    [tallerId, monto / meses, nuevo],
  );
  return nuevo;
}

class AbonoController {
  // Para el administrador del taller: solo ve su estado.
  async miAbono(req, res, next) {
    try {
      await asegurarTablas();
      const [[fila]] = await pool.query("SELECT monto, vence, activo FROM taller_abono WHERE taller_id = ?", [req.tallerId]);
      const e = calcularEstado(fila);
      return res.json({ status: "success", data: { ...e, monto: fila ? Number(fila.monto) : 0, mp_disponible: Boolean(process.env.MP_ACCESS_TOKEN) && Boolean(fila && Number(fila.monto) > 0 && Number(fila.activo)) } });
    } catch (e) { next(e); }
  }

  // Para el administrador del taller: sus propios pagos (nunca los de otro taller).
  async misPagos(req, res, next) {
    try {
      await asegurarTablas();
      const [rows] = await pool.query(
        "SELECT id, fecha, monto, metodo, meses, vence_nuevo FROM taller_abono_pagos WHERE taller_id = ? ORDER BY fecha DESC, id DESC LIMIT 60",
        [req.tallerId],
      );
      const data = rows.map((r) => ({ ...r, fecha: soloFecha(r.fecha), vence_nuevo: soloFecha(r.vence_nuevo), monto: Number(r.monto) }));
      return res.json({ status: "success", data });
    } catch (e) { next(e); }
  }

  // Consola central: todos los talleres con su estado.
  async listar(req, res, next) {
    try {
      await asegurarTablas();
      const [rows] = await pool.query(
        `SELECT t.id, t.nombre, a.monto, a.vence, a.activo, a.notas,
                (SELECT MAX(p.fecha) FROM taller_abono_pagos p WHERE p.taller_id = t.id) AS ultimo_pago
           FROM talleres t LEFT JOIN taller_abono a ON a.taller_id = t.id ORDER BY t.nombre`,
      );
      const orden = { VENCIDO: 0, POR_VENCER: 1, AL_DIA: 2, SIN_ABONO: 3 };
      const data = rows
        .map((r) => ({ id: r.id, nombre: r.nombre, monto: Number(r.monto || 0), notas: r.notas || "", ultimo_pago: soloFecha(r.ultimo_pago), ...calcularEstado(r) }))
        .sort((a, b) => orden[a.estado] - orden[b.estado] || (a.dias ?? 0) - (b.dias ?? 0));
      return res.json({ status: "success", data });
    } catch (e) { next(e); }
  }

  async guardar(req, res, next) {
    try {
      await asegurarTablas();
      const id = Number(req.params.tallerId);
      const { monto, vence, notas, activo } = req.body || {};
      const m = Number(monto ?? 0);
      if (!Number.isFinite(m) || m < 0) throw err(400, "El monto no es válido.");
      if (vence && !FECHA.test(vence)) throw err(400, "La fecha de vencimiento no es válida.");
      const [[t]] = await pool.query("SELECT id FROM talleres WHERE id = ?", [id]);
      if (!t) throw err(404, "Taller no encontrado.");
      await pool.query(
        `INSERT INTO taller_abono (taller_id, monto, vence, activo, notas) VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE monto = VALUES(monto), vence = VALUES(vence), activo = VALUES(activo), notas = VALUES(notas)`,
        [id, m, vence || null, activo === false ? 0 : 1, notas ? String(notas).slice(0, 300) : null],
      );
      return res.json({ status: "success", message: "Abono guardado." });
    } catch (e) { next(e); }
  }

  async pagos(req, res, next) {
    try {
      await asegurarTablas();
      const [rows] = await pool.query(
        "SELECT id, fecha, monto, metodo, meses, vence_anterior, vence_nuevo, nota FROM taller_abono_pagos WHERE taller_id = ? ORDER BY fecha DESC, id DESC LIMIT 60",
        [Number(req.params.tallerId)],
      );
      const data = rows.map((r) => ({ ...r, fecha: soloFecha(r.fecha), vence_anterior: soloFecha(r.vence_anterior), vence_nuevo: soloFecha(r.vence_nuevo), monto: Number(r.monto) }));
      return res.json({ status: "success", data });
    } catch (e) { next(e); }
  }

  // Registrar un pago: corre el vencimiento tantos meses como se pagaron.
  async registrarPago(req, res, next) {
    try {
      await asegurarTablas();
      const id = Number(req.params.tallerId);
      const { monto, metodo = "TRANSFERENCIA", nota } = req.body || {};
      const fecha = req.body?.fecha || hoyAR();
      const meses = Number(req.body?.meses ?? 1);
      const m = Number(monto);
      if (!Number.isFinite(m) || m <= 0) throw err(400, "Poné el monto que pagó.");
      if (!FECHA.test(fecha)) throw err(400, "La fecha del pago no es válida.");
      if (!Number.isInteger(meses) || meses < 1 || meses > 24) throw err(400, "Los meses pagados tienen que ser de 1 a 24.");
      if (!METODOS.includes(metodo)) throw err(400, "Forma de pago no válida.");
      const [[t]] = await pool.query("SELECT id FROM talleres WHERE id = ?", [id]);
      if (!t) throw err(404, "Taller no encontrado.");
      const nuevo = await aplicarPago(pool, { tallerId: id, monto: m, metodo, fecha, meses, nota });
      return res.status(201).json({ status: "success", data: { vence: nuevo } });
    } catch (e) { next(e); }
  }
}

module.exports = new AbonoController();
module.exports.calcularEstado = calcularEstado;
module.exports.aplicarPago = aplicarPago;
module.exports.asegurarTablas = asegurarTablas;
module.exports.hoyAR = hoyAR;
module.exports.sumarMeses = sumarMeses;
