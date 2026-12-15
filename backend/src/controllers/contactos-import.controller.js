// Importar clientes (con sus vehículos) y proveedores desde un Excel. Llega en lotes chicos y cada lote es atómico.
// Nunca pisa datos: lo que ya existe (cliente con el mismo teléfono y nombre, patente, proveedor con el mismo nombre)
// se saltea y se informa.
const pool = require("../config/db");

const errorHttp = (msg, status = 400) => {
  const err = new Error(msg);
  err.statusCode = status;
  return err;
};
const MAX_LOTE = 100;
const txt = (v, max) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);
const clave = (v) => String(v ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const entero = (v, i, campo) => {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 9999999) throw errorHttp(`La fila ${i + 1} tiene un valor inválido en ${campo}`);
  return Math.round(n);
};

function leerLote(body) {
  const filas = Array.isArray(body?.filas) ? body.filas : [];
  if (filas.length === 0) throw errorHttp("No hay filas para cargar");
  if (filas.length > MAX_LOTE) throw errorHttp(`Demasiadas filas de una vez (máximo ${MAX_LOTE})`);
  return filas;
}

class ContactosImportController {
  // fila: { nombre_completo, telefono?, email?, patente?, marca?, modelo?, anio?, kilometraje? }
  async importarClientes(req, res, next) {
    let conn;
    try {
      const filas = leerLote(req.body).map((f, i) => {
        const nombre = txt(f?.nombre_completo, 120);
        if (!nombre) throw errorHttp(`La fila ${i + 1} no tiene nombre`);
        const patente = txt(f?.patente, 15).toUpperCase().replace(/\s+/g, "");
        return {
          nombre, telefono: txt(f?.telefono, 30), email: txt(f?.email, 120) || null, patente,
          marca: txt(f?.marca, 60) || "Sin especificar", modelo: txt(f?.modelo, 60) || "Sin especificar",
          anio: entero(f?.anio, i, "año"), kilometraje: entero(f?.kilometraje, i, "kilometraje") ?? 0,
        };
      });

      conn = await pool.getConnection();
      await conn.beginTransaction();
      const telefonos = [...new Set(filas.map((f) => f.telefono))];
      const [clientes] = await conn.query(
        "SELECT id, nombre_completo, telefono FROM clientes WHERE taller_id = ? AND deleted_at IS NULL AND telefono IN (?)",
        [req.tallerId, telefonos],
      );
      const idsCliente = new Map(clientes.map((c) => [`${c.telefono}|${clave(c.nombre_completo)}`, c.id]));
      const patentes = filas.map((f) => f.patente).filter(Boolean);
      const [yaPatentes] = patentes.length
        ? await conn.query("SELECT patente FROM vehiculos WHERE taller_id = ? AND patente IN (?)", [req.tallerId, patentes])
        : [[]];
      const patentesUsadas = new Set(yaPatentes.map((v) => String(v.patente).toUpperCase()));

      const r = { clientes_nuevos: 0, clientes_existentes: 0, vehiculos_nuevos: 0, vehiculos_saltados: [] };
      const vistosEnLote = new Set();
      for (const f of filas) {
        const k = `${f.telefono}|${clave(f.nombre)}`;
        let clienteId = idsCliente.get(k);
        if (clienteId) r.clientes_existentes += 1;
        else {
          const [ins] = await conn.query(
            "INSERT INTO clientes (taller_id, nombre_completo, telefono, email) VALUES (?, ?, ?, ?)",
            [req.tallerId, f.nombre, f.telefono, f.email],
          );
          clienteId = ins.insertId;
          idsCliente.set(k, clienteId);
          r.clientes_nuevos += 1;
        }
        if (!f.patente) continue;
        if (patentesUsadas.has(f.patente) || vistosEnLote.has(f.patente)) { r.vehiculos_saltados.push(f.patente); continue; }
        vistosEnLote.add(f.patente);
        await conn.query(
          "INSERT INTO vehiculos (taller_id, cliente_id, patente, marca, modelo, anio, kilometraje) VALUES (?, ?, ?, ?, ?, ?, ?)",
          [req.tallerId, clienteId, f.patente, f.marca, f.modelo, f.anio, f.kilometraje],
        );
        r.vehiculos_nuevos += 1;
      }
      await conn.commit();
      return res.status(200).json({ status: "success", data: r });
    } catch (error) {
      try { await conn?.rollback(); } catch { /* sin transacción */ }
      next(error);
    } finally {
      conn?.release();
    }
  }

  // fila: { nombre, telefono?, rubro? }
  async importarProveedores(req, res, next) {
    let conn;
    try {
      const vistos = new Map();
      leerLote(req.body).forEach((f, i) => {
        const nombre = txt(f?.nombre, 160);
        if (!nombre) throw errorHttp(`La fila ${i + 1} no tiene nombre`);
        vistos.set(clave(nombre), { nombre, telefono: txt(f?.telefono, 60) || null, rubro: txt(f?.rubro, 100) || null });
      });
      const filas = [...vistos.values()];

      conn = await pool.getConnection();
      await conn.beginTransaction();
      const [existentes] = await conn.query("SELECT nombre FROM proveedores WHERE taller_id = ?", [req.tallerId]);
      const ya = new Set(existentes.map((p) => clave(p.nombre)));
      const nuevos = filas.filter((f) => !ya.has(clave(f.nombre)));
      if (nuevos.length) {
        await conn.query(
          "INSERT INTO proveedores (taller_id, nombre, telefono, rubro, saldo) VALUES ?",
          [nuevos.map((f) => [req.tallerId, f.nombre, f.telefono, f.rubro, 0])],
        );
      }
      await conn.commit();
      return res.status(200).json({ status: "success", data: { creados: nuevos.length, ya_existian: filas.length - nuevos.length } });
    } catch (error) {
      try { await conn?.rollback(); } catch { /* sin transacción */ }
      next(error);
    } finally {
      conn?.release();
    }
  }

  async fin(req, res, next) {
    try {
      return res.status(200).json({ status: "success", data: {} });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new ContactosImportController();
