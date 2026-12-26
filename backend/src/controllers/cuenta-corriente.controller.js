// Cuenta corriente (clientes y proveedores) y transferencias entre billeteras.
// Todo se guarda por taller en la base: ya no depende del navegador de quien lo cargó.
const pool = require("../config/db");
const { enAR } = require("../utils/fechas");

const errorHttp = (msg, status = 400) => {
  const err = new Error(msg);
  err.statusCode = status;
  return err;
};

const FALTAN_TABLAS =
  "Falta crear las tablas en la base. Ejecutá backend/scripts/crear-cuenta-corriente-transferencias.sql.";

const tablaFaltante = (error) => error?.code === "ER_NO_SUCH_TABLE";

const TIPOS = ["CARGO_CLIENTE", "COBRO_CLIENTE", "PAGO_PROVEEDOR"];
const BILLETERAS = ["EFECTIVO", "BANCO", "MERCADO_PAGO"];
const METODOS = ["EFECTIVO", "TRANSFERENCIA", "TARJETA", "MERCADO_PAGO", "OTRO"];
const FECHA_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function fechaValida(valor) {
  if (valor === undefined || valor === null || valor === "") return null;
  const s = String(valor).slice(0, 10);
  if (!FECHA_REGEX.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) {
    throw errorHttp("Fecha inválida (usá AAAA-MM-DD)");
  }
  return s;
}

function leerMovimiento(raw, { permitirProveedor } = {}) {
  const entidad = String(raw?.entidad || "").trim();
  if (!entidad) throw errorHttp("Indicá el cliente o proveedor");
  if (entidad.length > 150) throw errorHttp("El nombre es demasiado largo (máximo 150)");
  const tipo = String(raw?.tipo || "");
  if (!TIPOS.includes(tipo) || (tipo === "PAGO_PROVEEDOR" && !permitirProveedor)) {
    throw errorHttp("Tipo de movimiento inválido");
  }
  const monto = Math.round(Number(raw?.monto) * 100) / 100;
  if (!Number.isFinite(monto) || monto <= 0 || monto > 999999999) {
    throw errorHttp("El monto debe ser mayor a 0");
  }
  const metodo = raw?.metodo_pago ? String(raw.metodo_pago) : null;
  if (metodo && !METODOS.includes(metodo)) throw errorHttp("Método de pago inválido");
  const notas = raw?.notas ? String(raw.notas).trim().slice(0, 255) : null;
  return { entidad, tipo, monto, metodo, notas, fecha: fechaValida(raw?.fecha) };
}

class CuentaCorrienteController {
  async listar(req, res, next) {
    try {
      const [rows] = await pool.query(
        `SELECT id, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, entidad, tipo, monto, metodo_pago, notas
           FROM cuenta_corriente_mov
          WHERE taller_id = ?
          ORDER BY fecha DESC, id DESC
          LIMIT 1000`,
        [req.tallerId],
      );
      return res.status(200).json({
        status: "success",
        data: rows.map((r) => ({ ...r, monto: Number(r.monto) })),
      });
    } catch (error) {
      if (tablaFaltante(error)) return res.status(200).json({ status: "success", data: [] });
      next(error);
    }
  }

  async crear(req, res, next) {
    try {
      const m = leerMovimiento(req.body);
      const [r] = await pool.query(
        `INSERT INTO cuenta_corriente_mov (taller_id, fecha, entidad, tipo, monto, metodo_pago, notas)
         VALUES (?, COALESCE(?, ${enAR("NOW()")}), ?, ?, ?, ?, ?)`,
        [req.tallerId, m.fecha, m.entidad, m.tipo, m.monto, m.metodo, m.notas],
      );
      return res.status(201).json({ status: "success", data: { id: r.insertId } });
    } catch (error) {
      if (tablaFaltante(error)) return next(errorHttp(FALTAN_TABLAS, 503));
      next(error);
    }
  }

  // Pasa a la base lo que antes quedaba en el navegador (una sola vez por navegador).
  async importar(req, res, next) {
    try {
      const lista = Array.isArray(req.body?.movimientos) ? req.body.movimientos : [];
      if (lista.length === 0) return res.status(200).json({ status: "success", data: { importados: 0 } });
      if (lista.length > 500) throw errorHttp("Demasiados movimientos para importar de una vez (máximo 500)");
      const movs = lista.map((x) => leerMovimiento(x, { permitirProveedor: true }));
      let importados = 0;
      for (const m of movs) {
        await pool.query(
          `INSERT INTO cuenta_corriente_mov (taller_id, fecha, entidad, tipo, monto, metodo_pago, notas)
           VALUES (?, COALESCE(?, ${enAR("NOW()")}), ?, ?, ?, ?, ?)`,
          [req.tallerId, m.fecha, m.entidad, m.tipo, m.monto, m.metodo, m.notas],
        );
        importados += 1;
      }
      return res.status(201).json({ status: "success", data: { importados } });
    } catch (error) {
      if (tablaFaltante(error)) return next(errorHttp(FALTAN_TABLAS, 503));
      next(error);
    }
  }

  // Solo se anulan cobros/cargos cargados a mano. Los pagos a proveedor quedan atados al
  // gasto de Caja y a la deuda, así que no se borran desde acá.
  async eliminar(req, res, next) {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) throw errorHttp("ID inválido");
      const [r] = await pool.query(
        "DELETE FROM cuenta_corriente_mov WHERE id = ? AND taller_id = ? AND tipo <> 'PAGO_PROVEEDOR'",
        [id, req.tallerId],
      );
      if (!r.affectedRows) throw errorHttp("Movimiento no encontrado o no se puede anular", 404);
      return res.status(200).json({ status: "success" });
    } catch (error) {
      if (tablaFaltante(error)) return next(errorHttp(FALTAN_TABLAS, 503));
      next(error);
    }
  }

  async listarTransferencias(req, res, next) {
    try {
      const fecha = fechaValida(req.query.fecha);
      if (!fecha) throw errorHttp("Indicá la fecha");
      const [rows] = await pool.query(
        `SELECT id, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, origen, destino, monto, nota
           FROM transferencias_caja
          WHERE taller_id = ? AND fecha = ?
          ORDER BY id DESC`,
        [req.tallerId, fecha],
      );
      return res.status(200).json({
        status: "success",
        data: rows.map((r) => ({ ...r, monto: Number(r.monto) })),
      });
    } catch (error) {
      if (tablaFaltante(error)) return res.status(200).json({ status: "success", data: [] });
      next(error);
    }
  }

  async crearTransferencia(req, res, next) {
    try {
      const { origen, destino } = req.body || {};
      if (!BILLETERAS.includes(origen) || !BILLETERAS.includes(destino)) {
        throw errorHttp("Billetera inválida");
      }
      if (origen === destino) throw errorHttp("Elegí dos billeteras distintas");
      const monto = Math.round(Number(req.body?.monto) * 100) / 100;
      if (!Number.isFinite(monto) || monto <= 0 || monto > 999999999) {
        throw errorHttp("El monto debe ser mayor a 0");
      }
      const nota = req.body?.nota ? String(req.body.nota).trim().slice(0, 255) : null;
      const fecha = fechaValida(req.body?.fecha);
      const [r] = await pool.query(
        `INSERT INTO transferencias_caja (taller_id, fecha, origen, destino, monto, nota)
         VALUES (?, COALESCE(?, ${enAR("NOW()")}), ?, ?, ?, ?)`,
        [req.tallerId, fecha, origen, destino, monto, nota],
      );
      return res.status(201).json({ status: "success", data: { id: r.insertId } });
    } catch (error) {
      if (tablaFaltante(error)) return next(errorHttp(FALTAN_TABLAS, 503));
      next(error);
    }
  }

  async eliminarTransferencia(req, res, next) {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) throw errorHttp("ID inválido");
      const [r] = await pool.query(
        "DELETE FROM transferencias_caja WHERE id = ? AND taller_id = ?",
        [id, req.tallerId],
      );
      if (!r.affectedRows) throw errorHttp("Transferencia no encontrada", 404);
      return res.status(200).json({ status: "success" });
    } catch (error) {
      if (tablaFaltante(error)) return next(errorHttp(FALTAN_TABLAS, 503));
      next(error);
    }
  }
}

module.exports = new CuentaCorrienteController();
