// Empleados del taller: ficha, forma de pago, adelantos/premios y liquidación mensual.
// Todo es solo para ADMIN. El sueldo liquidado queda como gasto en caja (categoría SUELDOS).
const pool = require("../config/db");
const { enAR } = require("../utils/fechas");

const err = (status, message) => Object.assign(new Error(message), { statusCode: status });
const MODALIDADES = ["FIJO", "HORA", "DIA", "COMISION", "MIXTO"];
const TIPOS_MOV = ["ADELANTO", "PREMIO", "CONSUMO"];
const METODOS = ["EFECTIVO", "TRANSFERENCIA"];
const redondear2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

let tablasListas = false;
async function asegurarTablas() {
  if (tablasListas) return;
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS empleados (
      id INT AUTO_INCREMENT PRIMARY KEY,
      taller_id INT NOT NULL,
      nombre VARCHAR(120) NOT NULL,
      dni VARCHAR(20) NULL,
      telefono VARCHAR(40) NULL,
      fecha_ingreso DATE NULL,
      modalidad VARCHAR(10) NOT NULL DEFAULT 'FIJO',
      sueldo_base DECIMAL(12,2) NOT NULL DEFAULT 0,
      comision_pct DECIMAL(5,2) NOT NULL DEFAULT 0,
      notas VARCHAR(300) NULL,
      activo TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_emp_taller (taller_id, activo)
    ) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci`);
    await pool.query(`CREATE TABLE IF NOT EXISTS empleado_liquidaciones (
      id INT AUTO_INCREMENT PRIMARY KEY,
      taller_id INT NOT NULL,
      empleado_id INT NOT NULL,
      periodo CHAR(7) NOT NULL,
      base DECIMAL(12,2) NOT NULL DEFAULT 0,
      comision DECIMAL(12,2) NOT NULL DEFAULT 0,
      premios DECIMAL(12,2) NOT NULL DEFAULT 0,
      descuentos DECIMAL(12,2) NOT NULL DEFAULT 0,
      total DECIMAL(12,2) NOT NULL DEFAULT 0,
      metodo_pago VARCHAR(20) NOT NULL DEFAULT 'EFECTIVO',
      detalle VARCHAR(400) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_liq (empleado_id, periodo),
      INDEX idx_liq_taller (taller_id, periodo)
    ) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci`);
    await pool.query(`CREATE TABLE IF NOT EXISTS empleado_movimientos (
      id INT AUTO_INCREMENT PRIMARY KEY,
      taller_id INT NOT NULL,
      empleado_id INT NOT NULL,
      tipo VARCHAR(10) NOT NULL,
      monto DECIMAL(12,2) NOT NULL,
      concepto VARCHAR(150) NULL,
      fecha DATE NOT NULL,
      liquidacion_id INT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_mov_emp (empleado_id, liquidacion_id)
    ) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci`);
    tablasListas = true;
  } catch (e) {
    console.error("No se pudieron crear las tablas de empleados:", e.message);
  }
}

const num = (v) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};
const idValido = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw err(400, "Identificador inválido.");
  return n;
};
const periodoValido = (p) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(p || ""))) throw err(400, "El período tiene que ser AAAA-MM (por ejemplo 2026-12).");
  return String(p);
};

function leerFicha(body, { parcial = false } = {}) {
  const out = {};
  if (!parcial || body?.nombre !== undefined) {
    const nombre = String(body?.nombre ?? "").trim();
    if (nombre.length < 2 || nombre.length > 120) throw err(400, "Poné el nombre del empleado.");
    out.nombre = nombre;
  }
  if (body?.dni !== undefined) out.dni = String(body.dni || "").trim().slice(0, 20) || null;
  if (body?.telefono !== undefined) out.telefono = String(body.telefono || "").trim().slice(0, 40) || null;
  if (body?.notas !== undefined) out.notas = String(body.notas || "").trim().slice(0, 300) || null;
  if (body?.fecha_ingreso !== undefined) {
    const f = String(body.fecha_ingreso || "").slice(0, 10);
    if (f && (!/^\d{4}-\d{2}-\d{2}$/.test(f) || Number.isNaN(Date.parse(`${f}T00:00:00Z`)))) throw err(400, "La fecha de ingreso no es válida.");
    out.fecha_ingreso = f || null;
  }
  if (!parcial || body?.modalidad !== undefined) {
    const m = String(body?.modalidad || "FIJO").toUpperCase();
    if (!MODALIDADES.includes(m)) throw err(400, "Forma de pago inválida.");
    out.modalidad = m;
  }
  if (body?.sueldo_base !== undefined) {
    const n = num(body.sueldo_base);
    if (!(n >= 0) || n > 100000000) throw err(400, "El sueldo base no es válido.");
    out.sueldo_base = redondear2(n);
  }
  if (body?.comision_pct !== undefined) {
    const n = num(body.comision_pct);
    if (!(n >= 0 && n <= 100)) throw err(400, "La comisión tiene que estar entre 0 y 100.");
    out.comision_pct = redondear2(n);
  }
  if (body?.activo !== undefined) out.activo = body.activo ? 1 : 0;
  return out;
}

async function traerEmpleado(db, tallerId, id) {
  const [[e]] = await db.query("SELECT * FROM empleados WHERE id = ? AND taller_id = ?", [id, tallerId]);
  if (!e) throw err(404, "Empleado no encontrado.");
  return e;
}

// Arma el recibo del mes: sueldo base + comisión + premios - adelantos/consumos pendientes.
// Los adelantos se descuentan de los más viejos a los más nuevos, sin pasarse de lo que le corresponde.
async function calcularLiquidacion(db, e, periodo, { horas = 0, dias = 0 } = {}) {
  let base = 0;
  if (e.modalidad === "FIJO" || e.modalidad === "MIXTO") base = Number(e.sueldo_base);
  if (e.modalidad === "HORA") base = Number(e.sueldo_base) * Math.max(0, horas);
  if (e.modalidad === "DIA") base = Number(e.sueldo_base) * Math.max(0, dias);
  base = redondear2(base);

  let manoDeObra = 0;
  let ordenes = 0;
  let sinAsignacion = false;
  if (e.modalidad === "COMISION" || e.modalidad === "MIXTO") {
    try {
      const [[r]] = await db.query(
        `SELECT COALESCE(SUM(total_mano_obra), 0) AS mo, COUNT(*) AS n FROM ordenes_trabajo
          WHERE taller_id = ? AND empleado_id = ? AND estado = 'ENTREGADO' AND deleted_at IS NULL
            AND DATE_FORMAT(fecha_entrega, '%Y-%m') = ?`,
        [e.taller_id, e.id, periodo],
      );
      manoDeObra = Number(r.mo || 0);
      ordenes = Number(r.n || 0);
    } catch (x) {
      if (x?.code !== "ER_BAD_FIELD_ERROR") throw x;
      sinAsignacion = true; // todavía no se corrió agregar-mecanico-orden.sql
    }
  }
  const comision = redondear2((manoDeObra * Number(e.comision_pct || 0)) / 100);

  const [movs] = await db.query(
    "SELECT * FROM empleado_movimientos WHERE empleado_id = ? AND taller_id = ? AND liquidacion_id IS NULL ORDER BY fecha ASC, id ASC",
    [e.id, e.taller_id],
  );
  const premios = redondear2(movs.filter((m) => m.tipo === "PREMIO").reduce((a, m) => a + Number(m.monto), 0));
  let disponible = redondear2(base + comision + premios);
  const aplicados = [];
  const pendientesSinDescontar = [];
  for (const m of movs.filter((x) => x.tipo !== "PREMIO")) {
    if (Number(m.monto) <= disponible + 0.001) {
      disponible = redondear2(disponible - Number(m.monto));
      aplicados.push(m);
    } else {
      pendientesSinDescontar.push(m);
    }
  }
  const descuentos = redondear2(aplicados.reduce((a, m) => a + Number(m.monto), 0));
  const total = redondear2(base + comision + premios - descuentos);
  return {
    periodo, modalidad: e.modalidad, base, mano_de_obra: redondear2(manoDeObra), ordenes, comision,
    premios, descuentos, total, sin_asignacion: sinAsignacion,
    movimientos_premio: movs.filter((m) => m.tipo === "PREMIO"),
    movimientos_aplicados: aplicados,
    movimientos_que_quedan: pendientesSinDescontar,
  };
}

class EmpleadosController {
  async listar(req, res, next) {
    try {
      await asegurarTablas();
      const [filas] = await pool.query(
        `SELECT e.*, COALESCE((SELECT SUM(CASE WHEN m.tipo = 'PREMIO' THEN -m.monto ELSE m.monto END)
                                 FROM empleado_movimientos m
                                WHERE m.empleado_id = e.id AND m.liquidacion_id IS NULL), 0) AS a_descontar
           FROM empleados e WHERE e.taller_id = ? ORDER BY e.activo DESC, e.nombre ASC`,
        [req.tallerId],
      );
      res.status(200).json({ status: "success", data: filas });
    } catch (e) { next(e); }
  }

  async crear(req, res, next) {
    try {
      await asegurarTablas();
      const f = leerFicha(req.body);
      const [r] = await pool.query(
        `INSERT INTO empleados (taller_id, nombre, dni, telefono, fecha_ingreso, modalidad, sueldo_base, comision_pct, notas)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [req.tallerId, f.nombre, f.dni ?? null, f.telefono ?? null, f.fecha_ingreso ?? null, f.modalidad, f.sueldo_base ?? 0, f.comision_pct ?? 0, f.notas ?? null],
      );
      res.status(201).json({ status: "success", data: { id: r.insertId } });
    } catch (e) { next(e); }
  }

  async actualizar(req, res, next) {
    try {
      await asegurarTablas();
      const id = idValido(req.params.id);
      const f = leerFicha(req.body, { parcial: true });
      const campos = Object.keys(f);
      if (campos.length === 0) throw err(400, "No hay nada para cambiar.");
      await traerEmpleado(pool, req.tallerId, id);
      await pool.query(`UPDATE empleados SET ${campos.map((c) => `${c} = ?`).join(", ")} WHERE id = ? AND taller_id = ?`, [...campos.map((c) => f[c]), id, req.tallerId]);
      res.status(200).json({ status: "success" });
    } catch (e) { next(e); }
  }

  async movimientos(req, res, next) {
    try {
      await asegurarTablas();
      const id = idValido(req.params.id);
      await traerEmpleado(pool, req.tallerId, id);
      const [movs] = await pool.query("SELECT * FROM empleado_movimientos WHERE empleado_id = ? AND taller_id = ? ORDER BY fecha DESC, id DESC LIMIT 200", [id, req.tallerId]);
      const [liqs] = await pool.query("SELECT * FROM empleado_liquidaciones WHERE empleado_id = ? AND taller_id = ? ORDER BY periodo DESC LIMIT 36", [id, req.tallerId]);
      res.status(200).json({ status: "success", data: { movimientos: movs, liquidaciones: liqs } });
    } catch (e) { next(e); }
  }

  async crearMovimiento(req, res, next) {
    try {
      await asegurarTablas();
      const id = idValido(req.params.id);
      const e = await traerEmpleado(pool, req.tallerId, id);
      const tipo = String(req.body?.tipo || "").toUpperCase();
      if (!TIPOS_MOV.includes(tipo)) throw err(400, "El tipo tiene que ser adelanto, consumo o premio.");
      const monto = redondear2(num(req.body?.monto));
      if (!(monto > 0) || monto > 100000000) throw err(400, "El monto tiene que ser mayor a 0.");
      const concepto = String(req.body?.concepto || "").trim().slice(0, 150) || null;
      const fecha = String(req.body?.fecha || "").slice(0, 10) || null;
      if (fecha && (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(`${fecha}T00:00:00Z`)))) throw err(400, "La fecha no es válida.");

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [r] = await conn.query(
          `INSERT INTO empleado_movimientos (taller_id, empleado_id, tipo, monto, concepto, fecha) VALUES (?, ?, ?, ?, ?, COALESCE(?, ${enAR("NOW()")}))`,
          [req.tallerId, id, tipo, monto, concepto, fecha],
        );
        // Un adelanto con plata de la caja queda como gasto del día, para que el efectivo cierre.
        if (tipo === "ADELANTO" && req.body?.desde_caja) {
          await conn.query(
            `INSERT INTO egresos_caja (taller_id, concepto, categoria, monto, metodo_pago, fecha) VALUES (?, ?, 'SUELDOS', ?, 'EFECTIVO', COALESCE(?, ${enAR("NOW()")}))`,
            [req.tallerId, `Adelanto a ${e.nombre}`, monto, fecha],
          );
        }
        await conn.commit();
        res.status(201).json({ status: "success", data: { id: r.insertId } });
      } catch (x) {
        await conn.rollback();
        throw x;
      } finally {
        conn.release();
      }
    } catch (e) { next(e); }
  }

  async borrarMovimiento(req, res, next) {
    try {
      await asegurarTablas();
      const id = idValido(req.params.id);
      const mid = idValido(req.params.mid);
      const [r] = await pool.query("DELETE FROM empleado_movimientos WHERE id = ? AND empleado_id = ? AND taller_id = ? AND liquidacion_id IS NULL", [mid, id, req.tallerId]);
      if (!r.affectedRows) throw err(404, "No se encontró, o ya fue liquidado (no se puede borrar).");
      res.status(200).json({ status: "success" });
    } catch (e) { next(e); }
  }

  async verLiquidacion(req, res, next) {
    try {
      await asegurarTablas();
      const id = idValido(req.params.id);
      const periodo = periodoValido(req.query.periodo);
      const e = await traerEmpleado(pool, req.tallerId, id);
      const horas = Math.max(0, num(req.query.horas) || 0);
      const dias = Math.max(0, num(req.query.dias) || 0);
      const [[ya]] = await pool.query("SELECT id FROM empleado_liquidaciones WHERE empleado_id = ? AND periodo = ?", [id, periodo]);
      const liq = await calcularLiquidacion(pool, e, periodo, { horas, dias });
      res.status(200).json({ status: "success", data: { ...liq, ya_liquidado: Boolean(ya) } });
    } catch (e) { next(e); }
  }

  async liquidar(req, res, next) {
    try {
      await asegurarTablas();
      const id = idValido(req.params.id);
      const periodo = periodoValido(req.body?.periodo);
      const metodo = String(req.body?.metodo_pago || "EFECTIVO").toUpperCase();
      if (!METODOS.includes(metodo)) throw err(400, "El método de pago tiene que ser efectivo o transferencia.");
      const horas = Math.max(0, num(req.body?.horas) || 0);
      const dias = Math.max(0, num(req.body?.dias) || 0);
      const e = await traerEmpleado(pool, req.tallerId, id);

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [[ya]] = await conn.query("SELECT id FROM empleado_liquidaciones WHERE empleado_id = ? AND periodo = ? FOR UPDATE", [id, periodo]);
        if (ya) throw err(409, `El sueldo de ${periodo} de ${e.nombre} ya está liquidado.`);
        const liq = await calcularLiquidacion(conn, e, periodo, { horas, dias });
        if (!(liq.total > 0)) throw err(400, "No hay nada para pagar en este período.");
        const detalle = `base ${liq.base} + comisión ${liq.comision} + premios ${liq.premios} - descuentos ${liq.descuentos}`.slice(0, 400);
        const [r] = await conn.query(
          `INSERT INTO empleado_liquidaciones (taller_id, empleado_id, periodo, base, comision, premios, descuentos, total, metodo_pago, detalle)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [req.tallerId, id, periodo, liq.base, liq.comision, liq.premios, liq.descuentos, liq.total, metodo, detalle],
        );
        const idsMarcar = [...liq.movimientos_premio, ...liq.movimientos_aplicados].map((m) => m.id);
        if (idsMarcar.length > 0) {
          await conn.query("UPDATE empleado_movimientos SET liquidacion_id = ? WHERE id IN (?) AND taller_id = ?", [r.insertId, idsMarcar, req.tallerId]);
        }
        // El sueldo pagado cuenta como gasto del taller.
        await conn.query(
          `INSERT INTO egresos_caja (taller_id, concepto, categoria, monto, metodo_pago, fecha) VALUES (?, ?, 'SUELDOS', ?, ?, ${enAR("NOW()")})`,
          [req.tallerId, `Sueldo ${periodo} - ${e.nombre}`, liq.total, metodo],
        );
        await conn.commit();
        res.status(201).json({ status: "success", data: { id: r.insertId, ...liq, movimientos_premio: undefined, movimientos_aplicados: undefined, movimientos_que_quedan: undefined } });
      } catch (x) {
        await conn.rollback();
        throw x;
      } finally {
        conn.release();
      }
    } catch (e) { next(e); }
  }

  // Asigna (o saca) el mecánico de una orden de trabajo. Sirve para calcular comisiones.
  async asignarMecanico(req, res, next) {
    try {
      await asegurarTablas();
      const ordenId = idValido(req.params.id);
      const empleadoId = req.body?.empleado_id === null || req.body?.empleado_id === "" || req.body?.empleado_id === undefined ? null : idValido(req.body.empleado_id);
      if (empleadoId) await traerEmpleado(pool, req.tallerId, empleadoId);
      try {
        const [r] = await pool.query("UPDATE ordenes_trabajo SET empleado_id = ? WHERE id = ? AND taller_id = ? AND deleted_at IS NULL", [empleadoId, ordenId, req.tallerId]);
        if (!r.affectedRows) throw err(404, "Orden no encontrada.");
      } catch (x) {
        if (x?.code === "ER_BAD_FIELD_ERROR") throw err(409, "Para asignar mecánicos falta actualizar la base de datos (script agregar-mecanico-orden.sql).");
        throw x;
      }
      res.status(200).json({ status: "success" });
    } catch (e) { next(e); }
  }
}

module.exports = new EmpleadosController();
