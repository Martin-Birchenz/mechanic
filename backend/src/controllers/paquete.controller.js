// Paquetes de servicio: un nombre ("Service completo") + una lista de ítems del catálogo con cantidad.
// Los precios NO se guardan: se leen del catálogo, así un aumento de precios llega a todos los paquetes.
const pool = require("../config/db");
const papelera = require("./papelera.controller");

const errorHttp = (msg, status = 400) => {
  const err = new Error(msg);
  err.statusCode = status;
  return err;
};

function tablaFaltante(error) {
  return error?.code === "ER_NO_SUCH_TABLE";
}

// Valida y normaliza { nombre, items: [{ stock_item_id, cantidad }] }
function leerPaquete(body) {
  const nombre = String(body?.nombre || "").trim();
  if (!nombre) throw errorHttp("Poné un nombre para el paquete");
  if (nombre.length > 120) throw errorHttp("El nombre es demasiado largo (máximo 120)");
  const crudos = Array.isArray(body?.items) ? body.items : [];
  if (crudos.length === 0) throw errorHttp("Agregá al menos un ítem al paquete");
  if (crudos.length > 40) throw errorHttp("Un paquete puede tener hasta 40 ítems");
  const porId = new Map();
  for (const it of crudos) {
    const id = Number(it?.stock_item_id);
    const cantidad = Number(it?.cantidad ?? 1);
    if (!Number.isInteger(id) || id <= 0) throw errorHttp("Hay un ítem inválido en el paquete");
    if (!Number.isFinite(cantidad) || cantidad < 0.001 || cantidad > 999 || Math.abs(cantidad * 1000 - Math.round(cantidad * 1000)) > 1e-6) {
      throw errorHttp("La cantidad de cada ítem debe estar entre 0,001 y 999 (hasta 3 decimales)");
    }
    porId.set(id, Math.round(((porId.get(id) || 0) + cantidad) * 1000) / 1000);
  }
  return { nombre, items: [...porId.entries()].map(([stock_item_id, cantidad]) => ({ stock_item_id, cantidad })) };
}

class PaqueteController {
  async listar(req, res, next) {
    try {
      const [rows] = await pool.query(
        `SELECT p.id AS paquete_id, p.nombre AS paquete_nombre,
                i.stock_item_id, i.cantidad,
                s.codigo, s.codigos_alternativos, s.nombre, s.marca, s.tipo,
                s.precio_venta, s.precio_costo, s.stock_actual
           FROM paquetes_servicio p
           LEFT JOIN paquete_servicio_items i ON i.paquete_id = p.id
           LEFT JOIN repuestos_stock s ON s.id = i.stock_item_id AND s.taller_id = p.taller_id
          WHERE p.taller_id = ?
          ORDER BY p.nombre ASC, i.id ASC`,
        [req.tallerId],
      );
      const paquetes = new Map();
      for (const r of rows) {
        if (!paquetes.has(r.paquete_id)) {
          paquetes.set(r.paquete_id, { id: r.paquete_id, nombre: r.paquete_nombre, items: [] });
        }
        if (r.stock_item_id && r.nombre) {
          paquetes.get(r.paquete_id).items.push({
            stock_item_id: r.stock_item_id,
            cantidad: Number(r.cantidad),
            codigo: r.codigo,
            codigos_alternativos: r.codigos_alternativos,
            nombre: r.nombre,
            marca: r.marca,
            tipo: r.tipo,
            precio_venta: Number(r.precio_venta),
            precio_costo: Number(r.precio_costo),
            stock_actual: Number(r.stock_actual),
          });
        }
      }
      return res.status(200).json({ status: "success", data: [...paquetes.values()] });
    } catch (error) {
      if (tablaFaltante(error)) return res.status(200).json({ status: "success", data: [] });
      next(error);
    }
  }

  async guardar(req, res, next) {
    const editando = req.params.id !== undefined;
    let connection;
    try {
      const { nombre, items } = leerPaquete(req.body);
      connection = await pool.getConnection();
      await connection.beginTransaction();

      const ids = items.map((i) => i.stock_item_id);
      const [validos] = await connection.query(
        "SELECT id FROM repuestos_stock WHERE taller_id = ? AND id IN (?)",
        [req.tallerId, ids],
      );
      if (validos.length !== ids.length) {
        throw errorHttp("Algún ítem del paquete ya no existe en el catálogo");
      }

      let paqueteId;
      if (editando) {
        const [[existente]] = await connection.query(
          "SELECT id FROM paquetes_servicio WHERE id = ? AND taller_id = ? FOR UPDATE",
          [req.params.id, req.tallerId],
        );
        if (!existente) throw errorHttp("Paquete no encontrado", 404);
        paqueteId = existente.id;
        await connection.query("UPDATE paquetes_servicio SET nombre = ? WHERE id = ?", [nombre, paqueteId]);
        await connection.query("DELETE FROM paquete_servicio_items WHERE paquete_id = ?", [paqueteId]);
      } else {
        const [r] = await connection.query(
          "INSERT INTO paquetes_servicio (taller_id, nombre) VALUES (?, ?)",
          [req.tallerId, nombre],
        );
        paqueteId = r.insertId;
      }
      await connection.query(
        "INSERT INTO paquete_servicio_items (paquete_id, stock_item_id, cantidad) VALUES ?",
        [items.map((i) => [paqueteId, i.stock_item_id, i.cantidad])],
      );
      await connection.commit();
      return res.status(editando ? 200 : 201).json({ status: "success", data: { id: paqueteId } });
    } catch (error) {
      try { await connection?.rollback(); } catch { /* sin transacción */ }
      if (tablaFaltante(error)) {
        return next(errorHttp("Falta crear las tablas de paquetes en la base de datos (ver instrucciones de instalación)", 503));
      }
      next(error);
    } finally {
      connection?.release();
    }
  }

  async eliminar(req, res, next) {
    try {
      await papelera.archivar("paquete", req.tallerId, req.params.id, req.user?.userId);
      await pool.query("DELETE FROM paquetes_servicio WHERE id = ? AND taller_id = ?", [req.params.id, req.tallerId]);
      return res.status(200).json({ status: "success", message: "Paquete eliminado" });
    } catch (error) {
      if (tablaFaltante(error)) return res.status(200).json({ status: "success", message: "Paquete eliminado" });
      next(error);
    }
  }
}

module.exports = new PaqueteController();
