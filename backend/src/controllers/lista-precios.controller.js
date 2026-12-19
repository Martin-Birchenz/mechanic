// Lista de precios de proveedores: ver, vincular con el stock y traer los costos de ahí.
const pool = require("../config/db");
const { mejorCoincidencia } = require("../utils/match-lista");

const errorHttp = (msg, status = 400) => {
  const err = new Error(msg);
  err.statusCode = status;
  return err;
};
const FALTAN_TABLAS =
  "Falta crear las tablas en la base. Ejecutá backend/scripts/crear-lista-precios-proveedor.sql.";
const tablaFaltante = (e) => e?.code === "ER_NO_SUCH_TABLE";
const IVA = 1.21;

const FALTAN_COLUMNAS =
  "Falta actualizar la base. Ejecutá backend/scripts/agregar-proveedor-iva-lista-precios.sql.";
const columnaFaltante = (e) => e?.code === "ER_BAD_FIELD_ERROR";
const aNumero = (r) => ({ ...r, precio: Number(r.precio), precio_anterior: r.precio_anterior === null ? null : Number(r.precio_anterior), iva_incluido: r.iva_incluido === null || r.iva_incluido === undefined ? null : Number(r.iva_incluido) === 1 });

const COLS = `l.id, l.proveedor_id, l.proveedor, l.marca, l.codigo, l.descripcion, l.rubro, l.presentacion, l.precio, l.precio_anterior, l.iva_incluido,
            DATE_FORMAT(l.fecha_lista, '%Y-%m-%d') AS fecha_lista, v.stock_item_id`;
const DESDE = `FROM lista_precios_proveedor l
       LEFT JOIN stock_lista_vinculo v ON v.lista_item_id = l.id AND v.taller_id = l.taller_id`;

async function listaDelTaller(tallerId) {
  const [rows] = await pool.query(`SELECT ${COLS} ${DESDE} WHERE l.taller_id = ? ORDER BY l.marca, l.descripcion`, [tallerId]);
  return rows.map(aNumero);
}

class ListaPreciosController {
  // Búsqueda en el servidor: la lista puede tener decenas de miles de líneas.
  async listar(req, res, next) {
    try {
      const q = String(req.query.q || "").trim().slice(0, 80);
      const proveedor = String(req.query.proveedor || "").trim();
      const marca = String(req.query.marca || "").trim();
      const limite = Math.min(Math.max(parseInt(req.query.limit, 10) || 300, 1), 500);
      const where = ["l.taller_id = ?"];
      const params = [req.tallerId];
      if (proveedor === "__SIN__") where.push("l.proveedor IS NULL");
      else if (proveedor) { where.push("l.proveedor = ?"); params.push(proveedor); }
      if (marca) { where.push("l.marca = ?"); params.push(marca); }
      if (q) {
        const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
        where.push("(l.descripcion LIKE ? OR l.codigo LIKE ? OR l.rubro LIKE ?)");
        params.push(like, like, like);
      }
      if (req.query.solo_vinculadas === "1") where.push("v.stock_item_id IS NOT NULL");
      const [filas] = await pool.query(
        `SELECT ${COLS} ${DESDE} WHERE ${where.join(" AND ")} ORDER BY l.marca, l.descripcion LIMIT ?`,
        [...params, limite],
      );
      const [[cuenta]] = await pool.query(`SELECT COUNT(*) AS total ${DESDE} WHERE ${where.join(" AND ")}`, params);
      return res.status(200).json({ status: "success", data: filas.map(aNumero), total: Number(cuenta?.total ?? filas.length) });
    } catch (error) {
      if (tablaFaltante(error)) return res.status(200).json({ status: "success", data: [], total: 0 });
      if (columnaFaltante(error)) return next(errorHttp(FALTAN_COLUMNAS, 503));
      next(error);
    }
  }

  // Compara el precio de un mismo artículo entre los proveedores (listas cargadas) y muestra la última compra de cada uno.
  async comparar(req, res, next) {
    try {
      const palabras = String(req.query.q || "").toLowerCase().split(/\s+/).map((x) => x.trim()).filter(Boolean).slice(0, 6);
      if (!palabras.length || palabras.join("").length < 2) return res.status(200).json({ status: "success", data: { lineas: [], compras: [] } });
      const esc = (t) => `%${t.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      const cond = palabras.map(() => "(l.descripcion LIKE ? OR l.codigo LIKE ? OR l.marca LIKE ?)").join(" AND ");
      const params = [req.tallerId];
      palabras.forEach((t) => params.push(esc(t), esc(t), esc(t)));
      const [filas] = await pool.query(
        `SELECT l.id, l.proveedor, l.marca, l.codigo, l.descripcion, l.presentacion, l.precio, l.iva_incluido,
                DATE_FORMAT(l.fecha_lista, '%Y-%m-%d') AS fecha_lista
           FROM lista_precios_proveedor l WHERE l.taller_id = ? AND ${cond} LIMIT 300`,
        params,
      );
      const lineas = filas.map((r) => {
        const precio = Number(r.precio);
        const incluido = r.iva_incluido === null || r.iva_incluido === undefined ? null : Number(r.iva_incluido) === 1;
        return { ...r, precio, iva_incluido: incluido, precio_con_iva: incluido === false ? Math.round(precio * IVA * 100) / 100 : precio };
      });
      lineas.sort((a, b) => a.precio_con_iva - b.precio_con_iva);

      let compras = [];
      try {
        const condC = palabras.map(() => "(descripcion LIKE ? OR codigo LIKE ?)").join(" AND ");
        const pc = [req.tallerId];
        palabras.forEach((t) => pc.push(esc(t), esc(t)));
        const [cs] = await pool.query(
          `SELECT proveedor_nombre, descripcion, cantidad, costo_unitario, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha
             FROM compras_proveedor WHERE taller_id = ? AND ${condC} ORDER BY fecha DESC, id DESC LIMIT 200`,
          pc,
        );
        const vistos = new Set();
        for (const c of cs) {
          const k = `${c.proveedor_nombre}|${c.descripcion}`;
          if (vistos.has(k)) continue;
          vistos.add(k);
          compras.push({ ...c, cantidad: Number(c.cantidad), costo_unitario: Number(c.costo_unitario) });
        }
      } catch (e) {
        if (!tablaFaltante(e)) throw e;
      }
      return res.status(200).json({ status: "success", data: { lineas, compras } });
    } catch (error) {
      if (tablaFaltante(error)) return res.status(200).json({ status: "success", data: { lineas: [], compras: [] } });
      if (columnaFaltante(error)) return next(errorHttp(FALTAN_COLUMNAS, 503));
      next(error);
    }
  }

  // Qué listas hay cargadas (proveedor, IVA y marcas) para armar los filtros.
  async resumen(req, res, next) {
    try {
      const [rows] = await pool.query(
        `SELECT proveedor, iva_incluido, marca, COUNT(*) AS lineas
           FROM lista_precios_proveedor WHERE taller_id = ? GROUP BY proveedor, iva_incluido, marca ORDER BY proveedor, marca`,
        [req.tallerId],
      );
      const data = rows.map((r) => ({ proveedor: r.proveedor, iva_incluido: r.iva_incluido === null ? null : Number(r.iva_incluido) === 1, marca: r.marca, lineas: Number(r.lineas) }));
      return res.status(200).json({ status: "success", data });
    } catch (error) {
      if (tablaFaltante(error)) return res.status(200).json({ status: "success", data: [] });
      if (columnaFaltante(error)) return next(errorHttp(FALTAN_COLUMNAS, 503));
      next(error);
    }
  }

  // Carga (o actualiza) un lote de líneas de UN proveedor. Si el código ya existe para ese
  // proveedor, se actualiza el precio y se guarda el anterior; si no, se crea.
  async importar(req, res, next) {
    try {
      let proveedor = String(req.body?.proveedor || "").trim();
      // Si viene de la agenda de Compras, se usa ese proveedor (y su nombre), no lo que se haya escrito.
      let proveedorId = null;
      if (req.body?.proveedor_id !== undefined && req.body?.proveedor_id !== null) {
        proveedorId = Number(req.body.proveedor_id);
        if (!Number.isInteger(proveedorId) || proveedorId <= 0) throw errorHttp("Proveedor inválido");
        const [[prov]] = await pool.query("SELECT id, nombre FROM proveedores WHERE id = ? AND taller_id = ?", [proveedorId, req.tallerId]);
        if (!prov) throw errorHttp("Ese proveedor no existe", 404);
        proveedor = String(prov.nombre).trim();
      }
      if (proveedor.length < 2 || proveedor.length > 120) throw errorHttp("Poné el nombre del proveedor (2 a 120 letras)");
      if (typeof req.body?.iva_incluido !== "boolean") throw errorHttp("Indicá si los precios incluyen IVA");
      const lineas = Array.isArray(req.body?.lineas) ? req.body.lineas : [];
      if (lineas.length === 0) throw errorHttp("No hay líneas para cargar");
      if (lineas.length > 500) throw errorHttp("Demasiadas líneas de una vez (máximo 500)");
      const texto = (v, max) => String(v ?? "").trim().slice(0, max);
      const limpias = [];
      for (const [i, l] of lineas.entries()) {
        const codigo = texto(l?.codigo, 80);
        const marcaL = texto(l?.marca, 80);
        const descripcion = texto(l?.descripcion, 255);
        const precio = Number(l?.precio);
        if (!codigo || !marcaL || !descripcion) throw errorHttp(`La línea ${i + 1} no tiene código, marca o descripción`);
        if (!Number.isFinite(precio) || precio < 0 || precio > 999999999) throw errorHttp(`La línea ${i + 1} tiene un precio inválido`);
        limpias.push([req.tallerId, proveedorId, proveedor, marcaL, codigo, descripcion, texto(l?.rubro, 100) || null, Math.round(precio * 100) / 100, req.body.iva_incluido ? 1 : 0]);
      }
      // Si el proveedor no vino de la agenda, se busca por nombre en Compras y, si no está, se crea ahí.
      if (proveedorId === null) {
        const [agenda] = await pool.query("SELECT id, nombre FROM proveedores WHERE taller_id = ?", [req.tallerId]);
        const igual = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
        const ya = agenda.find((p) => igual(p.nombre, proveedor));
        if (ya) { proveedorId = ya.id; proveedor = String(ya.nombre).trim(); }
        else {
          const [alta] = await pool.query("INSERT INTO proveedores (taller_id, nombre, saldo) VALUES (?, ?, 0)", [req.tallerId, proveedor]);
          proveedorId = alta.insertId;
        }
        for (const f of limpias) { f[1] = proveedorId; f[2] = proveedor; }
      }
      await pool.query(
        `INSERT INTO lista_precios_proveedor (taller_id, proveedor_id, proveedor, marca, codigo, descripcion, rubro, precio, iva_incluido, fecha_lista)
         VALUES ? AS nuevo
         ON DUPLICATE KEY UPDATE
           precio_anterior = IF(lista_precios_proveedor.precio <> nuevo.precio, lista_precios_proveedor.precio, lista_precios_proveedor.precio_anterior),
           precio = nuevo.precio, proveedor_id = nuevo.proveedor_id, descripcion = nuevo.descripcion, rubro = nuevo.rubro,
           iva_incluido = nuevo.iva_incluido, fecha_lista = nuevo.fecha_lista`,
        [limpias.map((f) => [...f, new Date().toISOString().slice(0, 10)])],
      );
      return res.status(200).json({ status: "success", data: { procesadas: limpias.length } });
    } catch (error) {
      if (tablaFaltante(error)) return next(errorHttp(FALTAN_TABLAS, 503));
      if (columnaFaltante(error)) return next(errorHttp(FALTAN_COLUMNAS, 503));
      next(error);
    }
  }

  // Marca que terminó una importación (solo sirve para dejarla en el historial).
  async importarFin(req, res, next) {
    try {
      const proveedor = String(req.body?.proveedor || "").trim().slice(0, 120);
      const total = Number(req.body?.total) || 0;
      return res.status(200).json({ status: "success", data: { proveedor, total } });
    } catch (error) {
      next(error);
    }
  }

  // Artículos del stock con una línea de la lista que casa con claridad (todavía sin vincular).
  async sugerencias(req, res, next) {
    try {
      const lista = await listaDelTaller(req.tallerId);
      const [stock] = await pool.query(
        `SELECT s.id, s.codigo, s.nombre, s.marca, s.precio_venta, s.precio_costo
           FROM repuestos_stock s
           LEFT JOIN stock_lista_vinculo v ON v.stock_item_id = s.id
          WHERE s.taller_id = ? AND s.tipo <> 'MANO_DE_OBRA' AND s.marca IS NOT NULL AND v.stock_item_id IS NULL`,
        [req.tallerId],
      );
      const yaVinculadas = new Set(lista.filter((l) => l.stock_item_id).map((l) => l.id));
      // Con ?proveedor=Nombre solo se buscan coincidencias en la lista de ese proveedor.
      const proveedor = String(req.query.proveedor || "").trim();
      const libres = lista.filter((l) => !yaVinculadas.has(l.id) && (!proveedor || l.proveedor === proveedor));
      const data = [];
      for (const s of stock) {
        const m = mejorCoincidencia(s, libres);
        if (m) {
          data.push({
            stock: { id: s.id, codigo: s.codigo, nombre: s.nombre, marca: s.marca, precio_venta: Number(s.precio_venta), precio_costo: Number(s.precio_costo) },
            lista: { id: m.lista.id, descripcion: m.lista.descripcion, precio: m.lista.precio, marca: m.lista.marca, iva_incluido: m.lista.iva_incluido },
            puntaje: m.puntaje,
            metodo: m.metodo,
          });
        }
      }
      // Dos artículos no pueden quedar pegados a la misma línea: si pasa, no se sugiere ninguno de los dos.
      const usos = new Map();
      for (const d of data) usos.set(d.lista.id, (usos.get(d.lista.id) || 0) + 1);
      return res.status(200).json({ status: "success", data: data.filter((d) => usos.get(d.lista.id) === 1) });
    } catch (error) {
      if (tablaFaltante(error)) return res.status(200).json({ status: "success", data: [] });
      next(error);
    }
  }

  async vincular(req, res, next) {
    try {
      const pares = Array.isArray(req.body?.pares) ? req.body.pares : [];
      if (pares.length === 0) throw errorHttp("No hay nada para vincular");
      if (pares.length > 500) throw errorHttp("Demasiados vínculos de una vez (máximo 500)");
      const limpios = pares.map((p) => ({ s: Number(p?.stock_item_id), l: Number(p?.lista_item_id) }));
      if (limpios.some((p) => !Number.isInteger(p.s) || !Number.isInteger(p.l) || p.s <= 0 || p.l <= 0)) {
        throw errorHttp("Vínculo inválido");
      }
      if (new Set(limpios.map((p) => p.s)).size !== limpios.length || new Set(limpios.map((p) => p.l)).size !== limpios.length) {
        throw errorHttp("Hay artículos o líneas repetidos en el pedido");
      }
      const [stockOk] = await pool.query("SELECT id FROM repuestos_stock WHERE taller_id = ? AND id IN (?)", [req.tallerId, limpios.map((p) => p.s)]);
      const [listaOk] = await pool.query("SELECT id FROM lista_precios_proveedor WHERE taller_id = ? AND id IN (?)", [req.tallerId, limpios.map((p) => p.l)]);
      if (stockOk.length !== limpios.length || listaOk.length !== limpios.length) {
        throw errorHttp("Algún artículo o línea no existe", 404);
      }
      // Una línea de la lista no puede estar pegada a dos artículos distintos.
      const [ocupadas] = await pool.query(
        "SELECT lista_item_id, stock_item_id FROM stock_lista_vinculo WHERE taller_id = ? AND lista_item_id IN (?)",
        [req.tallerId, limpios.map((p) => p.l)],
      );
      const mapa = new Map(limpios.map((p) => [p.l, p.s]));
      if (ocupadas.some((o) => mapa.get(o.lista_item_id) !== o.stock_item_id)) {
        throw errorHttp("Esa línea de la lista ya está vinculada a otro artículo", 409);
      }
      for (const p of limpios) {
        await pool.query(
          `INSERT INTO stock_lista_vinculo (stock_item_id, lista_item_id, taller_id) VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE lista_item_id = VALUES(lista_item_id)`,
          [p.s, p.l, req.tallerId],
        );
      }
      return res.status(201).json({ status: "success", data: { vinculados: limpios.length } });
    } catch (error) {
      if (tablaFaltante(error)) return next(errorHttp(FALTAN_TABLAS, 503));
      next(error);
    }
  }

  async desvincular(req, res, next) {
    try {
      const id = Number(req.params.stockId);
      if (!Number.isInteger(id) || id <= 0) throw errorHttp("ID inválido");
      await pool.query("DELETE FROM stock_lista_vinculo WHERE stock_item_id = ? AND taller_id = ?", [id, req.tallerId]);
      return res.status(200).json({ status: "success" });
    } catch (error) {
      if (tablaFaltante(error)) return next(errorHttp(FALTAN_TABLAS, 503));
      next(error);
    }
  }

  // Une las líneas de lista que no tienen proveedor (de una marca) con un proveedor de la agenda,
  // y opcionalmente dice si esos precios ya traen IVA. Solo toca líneas sin proveedor.
  async asignarProveedor(req, res, next) {
    try {
      const proveedorId = Number(req.body?.proveedor_id);
      const marca = String(req.body?.marca || "").trim();
      const iva = req.body?.iva_incluido;
      if (!Number.isInteger(proveedorId) || proveedorId <= 0) throw errorHttp("Elegí un proveedor");
      if (!marca || marca.length > 100) throw errorHttp("Falta la marca");
      if (iva !== undefined && iva !== null && typeof iva !== "boolean") throw errorHttp("IVA inválido");
      const [[prov]] = await pool.query("SELECT id, nombre FROM proveedores WHERE id = ? AND taller_id = ?", [proveedorId, req.tallerId]);
      if (!prov) throw errorHttp("Ese proveedor no existe", 404);
      const sets = ["proveedor_id = ?", "proveedor = ?"];
      const params = [prov.id, String(prov.nombre).trim()];
      if (typeof iva === "boolean") { sets.push("iva_incluido = ?"); params.push(iva ? 1 : 0); }
      let res2;
      try {
        [res2] = await pool.query(
          `UPDATE lista_precios_proveedor SET ${sets.join(", ")} WHERE taller_id = ? AND proveedor IS NULL AND marca = ?`,
          [...params, req.tallerId, marca],
        );
      } catch (e) {
        if (e?.code === "ER_DUP_ENTRY") throw errorHttp("Ese proveedor ya tiene líneas de esa marca con los mismos códigos. Revisá su lista antes de unirlas.", 409);
        throw e;
      }
      return res.status(200).json({ status: "success", data: { actualizadas: Number(res2?.affectedRows || 0), proveedor: prov.nombre } });
    } catch (error) {
      if (tablaFaltante(error)) return next(errorHttp(FALTAN_TABLAS, 503));
      if (columnaFaltante(error)) return next(errorHttp(FALTAN_COLUMNAS, 503));
      next(error);
    }
  }

  // Pone como costo del artículo el precio de su línea de la lista, con IVA (igual que el precio de venta).
  // Cada lista sabe si su precio ya trae IVA. Para las líneas viejas que no lo saben hay que decirlo en `iva`.
  async aplicarCostos(req, res, next) {
    try {
      let ids = null;
      if (req.body?.stock_item_ids !== undefined) {
        ids = (Array.isArray(req.body.stock_item_ids) ? req.body.stock_item_ids : []).map(Number);
        if (ids.length === 0 || ids.some((i) => !Number.isInteger(i) || i <= 0)) throw errorHttp("Selección inválida");
      }
      const filtroIds = ids ? " AND s.id IN (?)" : "";
      const baseParams = ids ? [req.tallerId, ids] : [req.tallerId];
      const [[pend]] = await pool.query(
        `SELECT COUNT(*) AS n FROM repuestos_stock s
           JOIN stock_lista_vinculo v ON v.stock_item_id = s.id AND v.taller_id = s.taller_id
           JOIN lista_precios_proveedor l ON l.id = v.lista_item_id AND l.taller_id = s.taller_id
          WHERE s.taller_id = ? AND l.iva_incluido IS NULL${filtroIds}`,
        baseParams,
      );
      const sinDefinir = Number(pend?.n || 0);
      const iva = String(req.body?.iva || "");
      if (sinDefinir > 0 && !["INCLUIDO", "NO_INCLUIDO"].includes(iva)) {
        throw errorHttp("Indicá si el precio de la lista incluye IVA");
      }
      const factorSinDefinir = iva === "NO_INCLUIDO" ? IVA : 1;
      const [r] = await pool.query(
        `UPDATE repuestos_stock s
           JOIN stock_lista_vinculo v ON v.stock_item_id = s.id AND v.taller_id = s.taller_id
           JOIN lista_precios_proveedor l ON l.id = v.lista_item_id AND l.taller_id = s.taller_id
            SET s.precio_costo = ROUND(l.precio * CASE WHEN l.iva_incluido IS NULL THEN ? WHEN l.iva_incluido = 1 THEN 1 ELSE ${IVA} END, 2)
          WHERE s.taller_id = ?${filtroIds}`,
        [factorSinDefinir, ...baseParams],
      );
      return res.status(200).json({ status: "success", data: { actualizados: r.affectedRows ?? 0 } });
    } catch (error) {
      if (tablaFaltante(error)) return next(errorHttp(FALTAN_TABLAS, 503));
      if (columnaFaltante(error)) return next(errorHttp(FALTAN_COLUMNAS, 503));
      next(error);
    }
  }
}

module.exports = new ListaPreciosController();
