// Importar artículos al stock desde un Excel: crea los nuevos y actualiza los que ya existen (por código).
// Llega en lotes chicos. Cada lote es atómico: o se guarda entero o no se guarda nada.
const pool = require("../config/db");

const errorHttp = (msg, status = 400) => {
  const err = new Error(msg);
  err.statusCode = status;
  return err;
};
const TIPOS = ["REPUESTO", "LUBRICANTE", "MANO_DE_OBRA"];
const MAX_LOTE = 200;
const CAMPOS_ACTUALIZABLES = ["nombre", "marca", "tipo", "stock_actual", "stock_minimo", "precio_costo", "precio_venta"];

// El stock negativo (el sistema anterior lo permitía) no frena el lote: se carga en 0.
const numero = (v, campo, i, { entero = false, negativoACero = false } = {}) => {
  if (v === undefined || v === null || v === "") return undefined;
  let n = Number(v);
  if (negativoACero && Number.isFinite(n) && n < 0) n = 0;
  if (!Number.isFinite(n) || n < 0 || n > 999999999) throw errorHttp(`La fila ${i + 1} tiene un valor inválido en ${campo}`);
  return entero ? Math.round(n) : Math.round(n * 100) / 100;
};

function leerItems(body) {
  const items = Array.isArray(body?.items) ? body.items : [];
  if (items.length === 0) throw errorHttp("No hay artículos para cargar");
  if (items.length > MAX_LOTE) throw errorHttp(`Demasiados artículos de una vez (máximo ${MAX_LOTE})`);
  const porCodigo = new Map();
  items.forEach((it, i) => {
    const codigo = String(it?.codigo ?? "").trim();
    const nombre = String(it?.nombre ?? "").trim();
    if (!codigo || codigo.length > 80) throw errorHttp(`La fila ${i + 1} no tiene un código válido`);
    if (!nombre) throw errorHttp(`La fila ${i + 1} no tiene nombre`);
    const tipo = it?.tipo === undefined || it?.tipo === null || it?.tipo === "" ? undefined : String(it.tipo).toUpperCase();
    if (tipo !== undefined && !TIPOS.includes(tipo)) throw errorHttp(`La fila ${i + 1} tiene un tipo inválido`);
    const limpio = {
      codigo,
      nombre: nombre.slice(0, 255),
      marca: it?.marca ? String(it.marca).trim().slice(0, 100) || undefined : undefined,
      tipo,
      stock_actual: numero(it?.stock_actual, "stock", i, { entero: true, negativoACero: true }),
      stock_minimo: numero(it?.stock_minimo, "stock mínimo", i, { entero: true }),
      precio_costo: numero(it?.precio_costo, "costo", i),
      precio_venta: numero(it?.precio_venta, "precio de venta", i),
    };
    porCodigo.set(codigo.toLowerCase(), limpio); // si el código viene repetido, queda el último
  });
  return [...porCodigo.values()];
}

class StockImportController {
  async importar(req, res, next) {
    let conn;
    try {
      const items = leerItems(req.body);
      const quiere = req.body?.actualizar && typeof req.body.actualizar === "object" ? req.body.actualizar : {};
      const campos = CAMPOS_ACTUALIZABLES.filter((c) => quiere[c] === true);

      conn = await pool.getConnection();
      await conn.beginTransaction();
      const [existentes] = await conn.query(
        "SELECT id, codigo FROM repuestos_stock WHERE taller_id = ? AND codigo IN (?)",
        [req.tallerId, items.map((i) => i.codigo)],
      );
      const idsPorCodigo = new Map();
      for (const e of existentes) {
        const k = String(e.codigo).trim().toLowerCase();
        idsPorCodigo.set(k, [...(idsPorCodigo.get(k) || []), e.id]);
      }

      const nuevos = [];
      let actualizados = 0;
      let sinCambios = 0;
      for (const it of items) {
        const ids = idsPorCodigo.get(it.codigo.toLowerCase());
        if (ids) {
          const sets = campos.filter((c) => it[c] !== undefined);
          if (sets.length === 0) { sinCambios += 1; continue; }
          await conn.query(
            `UPDATE repuestos_stock SET ${sets.map((c) => `${c} = ?`).join(", ")} WHERE taller_id = ? AND id IN (?)`,
            [...sets.map((c) => it[c]), req.tallerId, ids],
          );
          actualizados += 1;
        } else {
          nuevos.push([
            req.tallerId, it.tipo || "REPUESTO", it.codigo, it.nombre, it.marca || null,
            it.stock_actual ?? 0, it.stock_minimo ?? 0, it.precio_costo ?? 0, it.precio_venta ?? 0,
          ]);
        }
      }
      if (nuevos.length) {
        await conn.query(
          "INSERT INTO repuestos_stock (taller_id, tipo, codigo, nombre, marca, stock_actual, stock_minimo, precio_costo, precio_venta) VALUES ?",
          [nuevos],
        );
      }
      await conn.commit();
      return res.status(200).json({ status: "success", data: { creados: nuevos.length, actualizados, sin_cambios: sinCambios } });
    } catch (error) {
      try { await conn?.rollback(); } catch { /* sin transacción */ }
      next(error);
    } finally {
      conn?.release();
    }
  }

  async importarFin(req, res, next) {
    try {
      return res.status(200).json({ status: "success", data: { creados: Number(req.body?.creados) || 0, actualizados: Number(req.body?.actualizados) || 0 } });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new StockImportController();
