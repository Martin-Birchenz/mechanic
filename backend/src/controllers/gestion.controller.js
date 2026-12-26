const { codigosDe, separarCodigos, mapaDeCodigos, conflictosDe, textoConflicto, gruposRepetidos, claveCodigo } = require("../utils/codigos");
const { hoyAR, enAR } = require("../utils/fechas");
// Cantidades: pueden ser decimales (líquidos a granel, ej. 4,5 L), con hasta 3 decimales. Si falta o es inválida, 1.
const cantidadValida = (v) => {
  const n = Math.round(Number(v) * 1000) / 1000;
  return Number.isFinite(n) && n > 0 ? n : 1;
};

// Artículos a granel: unidad "L" (litros: aceite, refrigerante), "KG" (kilos: garrafas de gas) o "u" (unidades)
// y capacidad del envase (ej. tambor de 205 L, garrafa de 13 kg).
const normalizarGranel = (body) => {
  const out = {};
  if (body.unidad !== undefined) {
    const u = String(body.unidad).trim();
    out.unidad = /^(l|lt|lts|litro|litros)$/i.test(u) ? "L" : /^(kg|kgs|kilo|kilos|kilogramo|kilogramos)$/i.test(u) ? "KG" : "u";
  }
  if (body.capacidad_envase !== undefined) {
    const c = Math.round(Number(String(body.capacidad_envase).replace(",", ".")) * 100) / 100;
    out.capacidad_envase = Number.isFinite(c) && c > 0 ? c : null;
  }
  return out;
};
const pool = require("../config/db");
const papelera = require("./papelera.controller");
const { subirBufferACloudinary } = require("../config/cloudinary");
const arcaService = require("../services/arca.service");
const { ARCA_SIMULAR } = require("../config/env");

class GestionController {
  // === 1. EGRESOS Y BALANCE MENSUAL ===
  async listarEgresos(req, res, next) {
    try {
      const { fecha } = req.query;
      let sql = "SELECT * FROM egresos_caja WHERE taller_id = ?";
      const params = [req.tallerId];

      if (fecha) {
        sql += " AND DATE(fecha) = ?";
        params.push(fecha);
      }
      sql += " ORDER BY fecha DESC";

      const [rows] = await pool.query(sql, params);
      return res.status(200).json({ status: "success", data: rows });
    } catch (error) {
      next(error);
    }
  }

  async crearEgreso(req, res, next) {
    try {
      const {
        concepto,
        categoria = "VARIOS",
        monto,
        metodo_pago = "EFECTIVO",
        fecha,
      } = req.body;
      if (!concepto || !monto || Number(monto) <= 0) {
        const err = new Error("Concepto y monto mayor a 0 son obligatorios");
        err.statusCode = 400;
        throw err;
      }

      const [result] = await pool.query(
        `INSERT INTO egresos_caja (taller_id, concepto, categoria, monto, metodo_pago, fecha)
         VALUES (?, ?, ?, ?, ?, COALESCE(?, ${enAR("NOW()")}))`,
        [
          req.tallerId,
          concepto.trim(),
          categoria,
          Number(monto),
          metodo_pago,
          fecha || null,
        ],
      );

      return res.status(201).json({
        status: "success",
        message: "Gasto registrado en caja",
        data: { id: result.insertId },
      });
    } catch (error) {
      next(error);
    }
  }

  async eliminarEgreso(req, res, next) {
    try {
      await papelera.archivar("egreso", req.tallerId, req.params.id, req.user?.userId);
      await pool.query(
        "DELETE FROM egresos_caja WHERE id = ? AND taller_id = ?",
        [req.params.id, req.tallerId],
      );
      return res
        .status(200)
        .json({ status: "success", message: "Gasto eliminado" });
    } catch (error) {
      next(error);
    }
  }

  async metricasMensuales(req, res, next) {
    try {
      const mes = req.query.mes || hoyAR().slice(0, 7);

      const [[ingresosRow]] = await pool.query(
        `SELECT COALESCE(SUM(p.monto), 0) AS total_ingresos, COUNT(p.id) AS cant_cobros
         FROM pagos p
         JOIN ordenes_trabajo o ON p.orden_id = o.id
         WHERE o.taller_id = ? 
           AND p.deleted_at IS NULL 
           AND DATE_FORMAT(${enAR("p.created_at")}, '%Y-%m') = ?`,
        [req.tallerId, mes],
      );

      let ventasMostrador = { total: 0, cant: 0 };
      try {
        const [[vm]] = await pool.query(
          `SELECT COALESCE(SUM(total), 0) AS total, COUNT(id) AS cant
             FROM ventas_mostrador
            WHERE taller_id = ? AND condicion = 'CONTADO'
              AND DATE_FORMAT(fecha, '%Y-%m') = ?`,
          [req.tallerId, mes],
        );
        ventasMostrador = { total: Number(vm.total || 0), cant: Number(vm.cant || 0) };
      } catch (error) {
        if (error?.code !== "ER_NO_SUCH_TABLE") throw error;
      }

      const [[egresosRow]] = await pool.query(
        `SELECT COALESCE(SUM(monto), 0) AS total_egresos
         FROM egresos_caja
         WHERE taller_id = ? AND DATE_FORMAT(fecha, '%Y-%m') = ?`,
        [req.tallerId, mes],
      );

      const [[ordenesRow]] = await pool.query(
        `SELECT COUNT(*) AS cant_ordenes, COALESCE(AVG(total_final), 0) AS ticket_promedio
         FROM ordenes_trabajo
         WHERE taller_id = ? AND deleted_at IS NULL AND DATE_FORMAT(fecha_ingreso, '%Y-%m') = ?`,
        [req.tallerId, mes],
      );

      const totalIngresos =
        Number(ingresosRow.total_ingresos || 0) + ventasMostrador.total;
      const totalEgresos = Number(egresosRow.total_egresos || 0);

      return res.status(200).json({
        status: "success",
        data: {
          mes,
          total_ingresos: totalIngresos,
          total_egresos: totalEgresos,
          balance_neto: totalIngresos - totalEgresos,
          cant_ordenes: Number(ordenesRow.cant_ordenes || 0),
          ticket_promedio: Math.round(Number(ordenesRow.ticket_promedio || 0)),
        },
      });
    } catch (error) {
      next(error);
    }
  }

  // === 2. STOCK DE REPUESTOS PROPIOS ===
  // Cada código (interno o de barras) tiene que ser de un solo artículo.
  async validarCodigosLibres(db, tallerId, codigos, excluirId) {
    const pedidos = codigos.filter((c) => claveCodigo(c));
    if (pedidos.length === 0) return;
    const [filas] = await db.query(
      "SELECT id, codigo, codigos_alternativos, nombre, marca FROM repuestos_stock WHERE taller_id = ?",
      [tallerId],
    ).catch(async (e) => {
      if (e?.code !== "ER_BAD_FIELD_ERROR") throw e;
      return db.query("SELECT id, codigo, nombre, marca FROM repuestos_stock WHERE taller_id = ?", [tallerId]);
    });
    const conflictos = conflictosDe(mapaDeCodigos(filas), pedidos, excluirId);
    if (conflictos.length > 0) {
      const err = new Error(`${conflictos.map(textoConflicto).join(" ")} Si es el mismo artículo, editá ese en lugar de crear otro.`);
      err.statusCode = 409;
      throw err;
    }
  }

  // Guarda unidad/capacidad del envase. Si todavía no se corrió el script SQL, avisa con claridad.
  async guardarGranel(db, tallerId, id, body) {
    const g = normalizarGranel(body);
    const campos = Object.keys(g);
    if (campos.length === 0) return;
    try {
      await db.query(
        `UPDATE repuestos_stock SET ${campos.map((c) => `${c} = ?`).join(", ")} WHERE id = ? AND taller_id = ?`,
        [...campos.map((c) => g[c]), id, tallerId],
      );
    } catch (err) {
      if (err?.code !== "ER_BAD_FIELD_ERROR") throw err;
      if (g.unidad === "L" || g.unidad === "KG" || g.capacidad_envase) {
        const e = new Error("Para cargar líquidos a granel falta actualizar la base de datos (script agregar-liquidos-granel.sql).");
        e.statusCode = 409;
        throw e;
      }
    }
  }

  async codigosRepetidos(req, res, next) {
    try {
      const [filas] = await pool.query(
        "SELECT id, codigo, codigos_alternativos, nombre, marca, stock_actual FROM repuestos_stock WHERE taller_id = ?",
        [req.tallerId],
      );
      return res.status(200).json({ status: "success", data: gruposRepetidos(filas) });
    } catch (error) {
      next(error);
    }
  }

  async listarStock(req, res, next) {
    try {
      const [rows] = await pool.query(
        "SELECT * FROM repuestos_stock WHERE taller_id = ? ORDER BY nombre ASC",
        [req.tallerId],
      );
      return res.status(200).json({ status: "success", data: rows });
    } catch (error) {
      next(error);
    }
  }

  async crearRepuesto(req, res, next) {
    try {
      const {
        tipo = "REPUESTO",
        codigo,
        codigos_alternativos,
        nombre,
        marca,
        stock_actual = 0,
        stock_minimo = 2,
        precio_costo = 0,
        precio_venta = 0,
        foto_url,
      } = req.body;

      if (!nombre || !String(nombre).trim()) {
        const err = new Error("El nombre del repuesto es obligatorio");
        err.statusCode = 400;
        throw err;
      }

      await this.validarCodigosLibres(pool, req.tallerId, [
        ...(codigo ? [String(codigo).trim()] : []),
        ...separarCodigos(codigos_alternativos),
      ]);

      let finalFotoUrl = foto_url ? String(foto_url).trim() : null;
      if (req.file?.buffer) {
        finalFotoUrl = await subirBufferACloudinary(
          req.file.buffer,
          "gestorcar/stock",
        );
      }

      const codAltNormalizado = Array.isArray(codigos_alternativos)
        ? codigos_alternativos.filter(Boolean).join(", ")
        : codigos_alternativos
          ? String(codigos_alternativos).trim()
          : null;

      let result;
      try {
        [result] = await pool.query(
          `INSERT INTO repuestos_stock (taller_id, tipo, codigo, codigos_alternativos, nombre, marca, stock_actual, stock_minimo, precio_costo, precio_venta, foto_url)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            req.tallerId,
            String(tipo || "REPUESTO").toUpperCase(),
            codigo ? String(codigo).trim() : null,
            codAltNormalizado,
            String(nombre).trim(),
            marca || null,
            Number(stock_actual) || 0,
            Number(stock_minimo) || 0,
            Number(precio_costo) || 0,
            Number(precio_venta) || 0,
            finalFotoUrl,
          ],
        );
      } catch (err) {
        if (err?.code !== "ER_BAD_FIELD_ERROR") throw err;
        [result] = await pool.query(
          `INSERT INTO repuestos_stock (taller_id, tipo, codigo, nombre, marca, stock_actual, stock_minimo, precio_costo, precio_venta, foto_url)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            req.tallerId,
            String(tipo || "REPUESTO").toUpperCase(),
            codigo ? String(codigo).trim() : null,
            String(nombre).trim(),
            marca || null,
            Number(stock_actual) || 0,
            Number(stock_minimo) || 0,
            Number(precio_costo) || 0,
            Number(precio_venta) || 0,
            finalFotoUrl,
          ],
        );
      }

      await this.guardarGranel(pool, req.tallerId, result.insertId, req.body);

      return res.status(201).json({
        status: "success",
        data: {
          id: result.insertId,
          foto_url: finalFotoUrl,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async ajustarStock(req, res, next) {
    try {
      const body = req.body || {};
      const {
        delta,
        tipo,
        codigo,
        codigos_alternativos,
        nombre,
        marca,
        stock_actual,
        stock_minimo,
        precio_costo,
        precio_venta,
        foto_url,
      } = body;

      const sets = [];
      const params = [];

      // Solo se controlan los códigos que se agregan o cambian (los repetidos viejos no frenan otras ediciones).
      if (codigo !== undefined || codigos_alternativos !== undefined) {
        const [[actual]] = await pool.query(
          "SELECT * FROM repuestos_stock WHERE id = ? AND taller_id = ?",
          [req.params.id, req.tallerId],
        );
        if (actual) {
          const yaTenia = new Set(codigosDe(actual).map(claveCodigo));
          const quiere = [
            ...(codigo !== undefined ? (codigo ? [String(codigo).trim()] : []) : []),
            ...(codigos_alternativos !== undefined ? separarCodigos(codigos_alternativos) : []),
          ].filter((c) => !yaTenia.has(claveCodigo(c)));
          await this.validarCodigosLibres(pool, req.tallerId, quiere, req.params.id);
        }
      }

      if (delta !== undefined) {
        sets.push("stock_actual = GREATEST(0, stock_actual + ?)");
        params.push(Number(delta));
      } else if (stock_actual !== undefined) {
        sets.push("stock_actual = GREATEST(0, ?)");
        params.push(Number(stock_actual));
      }

      if (stock_minimo !== undefined) {
        sets.push("stock_minimo = GREATEST(0, ?)");
        params.push(Number(stock_minimo));
      }
      if (tipo !== undefined) {
        sets.push("tipo = ?");
        params.push(String(tipo).toUpperCase());
      }
      if (codigo !== undefined) {
        sets.push("codigo = ?");
        params.push(codigo ? String(codigo).trim() : null);
      }
      if (nombre !== undefined && String(nombre).trim()) {
        sets.push("nombre = ?");
        params.push(String(nombre).trim());
      }
      if (marca !== undefined) {
        sets.push("marca = ?");
        params.push(marca ? String(marca).trim() : null);
      }
      if (precio_costo !== undefined) {
        sets.push("precio_costo = GREATEST(0, ?)");
        params.push(Number(precio_costo));
      }
      if (precio_venta !== undefined) {
        sets.push("precio_venta = GREATEST(0, ?)");
        params.push(Number(precio_venta));
      }

      let finalFotoUrl;
      if (req.file?.buffer) {
        finalFotoUrl = await subirBufferACloudinary(
          req.file.buffer,
          "gestorcar/stock",
        );
      } else if (foto_url !== undefined) {
        finalFotoUrl = foto_url ? String(foto_url).trim() : null;
      }

      if (finalFotoUrl !== undefined) {
        sets.push("foto_url = ?");
        params.push(finalFotoUrl);
      }

      const codAltNormalizado =
        codigos_alternativos !== undefined
          ? Array.isArray(codigos_alternativos)
            ? codigos_alternativos.filter(Boolean).join(", ")
            : codigos_alternativos
              ? String(codigos_alternativos).trim()
              : null
          : undefined;

      if (req.body.unidad !== undefined || req.body.capacidad_envase !== undefined) {
        await this.guardarGranel(pool, req.tallerId, req.params.id, req.body);
      }

      if (sets.length > 0 || codAltNormalizado !== undefined) {
        try {
          const allSets = [...sets];
          const allParams = [...params];
          if (codAltNormalizado !== undefined) {
            allSets.push("codigos_alternativos = ?");
            allParams.push(codAltNormalizado);
          }
          allParams.push(req.params.id, req.tallerId);
          await pool.query(
            `UPDATE repuestos_stock SET ${allSets.join(", ")} WHERE id = ? AND taller_id = ?`,
            allParams,
          );
        } catch (err) {
          if (err?.code !== "ER_BAD_FIELD_ERROR") throw err;
          if (sets.length > 0) {
            params.push(req.params.id, req.tallerId);
            await pool.query(
              `UPDATE repuestos_stock SET ${sets.join(", ")} WHERE id = ? AND taller_id = ?`,
              params,
            );
          }
        }
      }

      return res.status(200).json({
        status: "success",
        message: "Stock actualizado",
        data:
          finalFotoUrl !== undefined ? { foto_url: finalFotoUrl } : undefined,
      });
    } catch (error) {
      next(error);
    }
  }

  // Aumento (o baja) masivo de precios de venta por porcentaje, para un tipo de ítem.
  async ajustarPreciosPorcentaje(req, res, next) {
    try {
      const tipo = String(req.body?.tipo || "").toUpperCase();
      const porcentaje = Number(req.body?.porcentaje);
      if (!["MANO_DE_OBRA", "REPUESTO", "LUBRICANTE"].includes(tipo)) {
        const err = new Error("Elegí el tipo de ítem a actualizar");
        err.statusCode = 400;
        throw err;
      }
      if (!Number.isFinite(porcentaje) || porcentaje === 0 || porcentaje < -50 || porcentaje > 100) {
        const err = new Error("El porcentaje debe ser distinto de 0 y estar entre -50 y 100");
        err.statusCode = 400;
        throw err;
      }
      const [result] = await pool.query(
        `UPDATE repuestos_stock
            SET precio_venta = ROUND(precio_venta * (1 + ? / 100), 0)
          WHERE taller_id = ? AND tipo = ?`,
        [porcentaje, req.tallerId, tipo],
      );
      return res.status(200).json({
        status: "success",
        message: `Precios actualizados (${porcentaje > 0 ? "+" : ""}${porcentaje}%)`,
        data: { actualizados: result.affectedRows ?? 0 },
      });
    } catch (error) {
      next(error);
    }
  }

  async eliminarRepuesto(req, res, next) {
    try {
      await papelera.archivar("repuesto", req.tallerId, req.params.id, req.user?.userId);
      await pool.query(
        "DELETE FROM repuestos_stock WHERE id = ? AND taller_id = ?",
        [req.params.id, req.tallerId],
      );
      return res
        .status(200)
        .json({ status: "success", message: "Ítem eliminado del stock" });
    } catch (error) {
      next(error);
    }
  }

  // === 3. PROVEEDORES, COMPRAS Y VENTAS DE MOSTRADOR ===
  async listarProveedores(req, res, next) {
    try {
      const [rows] = await pool.query(
        "SELECT * FROM proveedores WHERE taller_id = ? ORDER BY nombre ASC",
        [req.tallerId],
      );
      return res.status(200).json({ status: "success", data: rows });
    } catch (error) {
      if (error?.code === "ER_NO_SUCH_TABLE") {
        return res.status(200).json({ status: "success", data: [] });
      }
      next(error);
    }
  }

  async crearProveedor(req, res, next) {
    try {
      const { nombre, telefono, rubro, saldo = 0 } = req.body;
      if (!nombre || !String(nombre).trim()) {
        const err = new Error("El nombre del proveedor es obligatorio");
        err.statusCode = 400;
        throw err;
      }
      const [result] = await pool.query(
        `INSERT INTO proveedores (taller_id, nombre, telefono, rubro, saldo)
         VALUES (?, ?, ?, ?, ?)`,
        [
          req.tallerId,
          String(nombre).trim(),
          telefono ? String(telefono).trim() : null,
          rubro ? String(rubro).trim() : null,
          Number(saldo) || 0,
        ],
      );
      return res.status(201).json({
        status: "success",
        data: {
          id: result.insertId,
          nombre: String(nombre).trim(),
          telefono: telefono || "",
          rubro: rubro || "",
          saldo: Number(saldo) || 0,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  // Corrige los datos de un proveedor. El nombre también está guardado en su lista de precios,
  // en sus compras y en sus pagos, así que al cambiarlo se actualiza todo junto.
  async editarProveedor(req, res, next) {
    const connection = await pool.getConnection();
    try {
      const campos = {};
      if (req.body?.nombre !== undefined) campos.nombre = String(req.body.nombre).trim();
      if (req.body?.telefono !== undefined) campos.telefono = String(req.body.telefono).trim().slice(0, 60) || null;
      if (req.body?.rubro !== undefined) campos.rubro = String(req.body.rubro).trim().slice(0, 100) || null;
      if (Object.keys(campos).length === 0) {
        const err = new Error("No hay nada para cambiar");
        err.statusCode = 400;
        throw err;
      }
      if (campos.nombre !== undefined && (campos.nombre.length < 2 || campos.nombre.length > 120)) {
        const err = new Error("El nombre debe tener entre 2 y 120 letras");
        err.statusCode = 400;
        throw err;
      }
      await connection.beginTransaction();
      const [[prov]] = await connection.query(
        "SELECT id, nombre FROM proveedores WHERE id = ? AND taller_id = ? FOR UPDATE",
        [req.params.id, req.tallerId],
      );
      if (!prov) {
        const err = new Error("Proveedor no encontrado");
        err.statusCode = 404;
        throw err;
      }
      const cambiaNombre = campos.nombre !== undefined && campos.nombre !== String(prov.nombre).trim();
      if (cambiaNombre) {
        const [otros] = await connection.query("SELECT id, nombre FROM proveedores WHERE taller_id = ? AND id <> ?", [req.tallerId, prov.id]);
        if (otros.some((o) => String(o.nombre).trim().toLowerCase() === campos.nombre.toLowerCase())) {
          const err = new Error("Ya tenés otro proveedor con ese nombre");
          err.statusCode = 409;
          throw err;
        }
      }
      const columnas = Object.keys(campos);
      await connection.query(
        `UPDATE proveedores SET ${columnas.map((c) => `${c} = ?`).join(", ")} WHERE id = ? AND taller_id = ?`,
        [...columnas.map((c) => campos[c]), prov.id, req.tallerId],
      );
      if (cambiaNombre) {
        const viejo = String(prov.nombre).trim();
        const intentar = async (sql, params) => {
          try {
            await connection.query(sql, params);
          } catch (e) {
            if (e?.code !== "ER_NO_SUCH_TABLE" && e?.code !== "ER_BAD_FIELD_ERROR") throw e;
          }
        };
        await intentar(
          "UPDATE lista_precios_proveedor SET proveedor = ? WHERE taller_id = ? AND (proveedor_id = ? OR (proveedor_id IS NULL AND proveedor = ?))",
          [campos.nombre, req.tallerId, prov.id, viejo],
        );
        await intentar(
          "UPDATE compras_proveedor SET proveedor_nombre = ? WHERE taller_id = ? AND (proveedor_id = ? OR (proveedor_id IS NULL AND proveedor_nombre = ?))",
          [campos.nombre, req.tallerId, prov.id, viejo],
        );
        await intentar(
          "UPDATE cuenta_corriente_mov SET entidad = ? WHERE taller_id = ? AND tipo = 'PAGO_PROVEEDOR' AND entidad = ?",
          [campos.nombre, req.tallerId, viejo],
        );
      }
      await connection.commit();
      return res.status(200).json({ status: "success", data: { id: prov.id, ...campos } });
    } catch (error) {
      try { await connection.rollback(); } catch { /* sin transacción activa */ }
      if (error?.code === "ER_DUP_ENTRY") {
        const err = new Error("Ese cambio choca con una lista de precios ya cargada. Revisala antes de renombrar.");
        err.statusCode = 409;
        return next(err);
      }
      next(error);
    } finally {
      connection.release();
    }
  }

  async pagarProveedor(req, res, next) {
    const connection = await pool.getConnection();
    try {
      const monto = Number(req.body?.monto);
      const metodo = String(req.body?.metodo_pago || "EFECTIVO");
      const notas = String(req.body?.notas || "").trim();
      if (!Number.isFinite(monto) || monto <= 0) {
        const err = new Error("El monto debe ser mayor a 0");
        err.statusCode = 400;
        throw err;
      }
      if (!["EFECTIVO", "TRANSFERENCIA", "TARJETA", "MERCADO_PAGO"].includes(metodo)) {
        const err = new Error("Medio de pago inválido");
        err.statusCode = 400;
        throw err;
      }
      await connection.beginTransaction();
      const [[prov]] = await connection.query(
        "SELECT id, nombre, saldo FROM proveedores WHERE id = ? AND taller_id = ? FOR UPDATE",
        [req.params.id, req.tallerId],
      );
      if (!prov) {
        const err = new Error("Proveedor no encontrado");
        err.statusCode = 404;
        throw err;
      }
      const deuda = Number(prov.saldo) || 0;
      if (monto > deuda + 0.009) {
        const err = new Error(`El pago supera la deuda actual ($${deuda})`);
        err.statusCode = 400;
        throw err;
      }
      await connection.query(
        "UPDATE proveedores SET saldo = saldo - ? WHERE id = ? AND taller_id = ?",
        [monto, prov.id, req.tallerId],
      );
      await connection.query(
        `INSERT INTO egresos_caja (taller_id, concepto, categoria, monto, metodo_pago, fecha)
         VALUES (?, ?, 'VARIOS', ?, ?, ${enAR("NOW()")})`,
        [req.tallerId, `Pago Proveedor (${prov.nombre}): ${notas || "Pago a cuenta"}`, monto, metodo],
      );
      try {
        await connection.query(
          `INSERT INTO cuenta_corriente_mov (taller_id, fecha, entidad, tipo, monto, metodo_pago, notas)
           VALUES (?, ${enAR("NOW()")}, ?, 'PAGO_PROVEEDOR', ?, ?, ?)`,
          [req.tallerId, prov.nombre, monto, metodo, notas || null],
        );
      } catch (e) {
        if (e?.code !== "ER_NO_SUCH_TABLE") throw e; // sin la tabla nueva, el pago igual se registra
      }
      await connection.commit();
      return res.status(201).json({
        status: "success",
        data: { proveedor_id: prov.id, saldo: Math.round((deuda - monto) * 100) / 100 },
      });
    } catch (error) {
      try { await connection.rollback(); } catch { /* sin transacción activa */ }
      next(error);
    } finally {
      connection.release();
    }
  }

  async listarCompras(req, res, next) {
    try {
      const [rows] = await pool.query(
        "SELECT * FROM compras_proveedor WHERE taller_id = ? ORDER BY fecha DESC, id DESC",
        [req.tallerId],
      );
      return res.status(200).json({ status: "success", data: rows });
    } catch (error) {
      if (error?.code === "ER_NO_SUCH_TABLE") {
        return res.status(200).json({ status: "success", data: [] });
      }
      next(error);
    }
  }

  async crearCompra(req, res, next) {
    const connection = await pool.getConnection();
    try {
      const {
        stock_item_id,
        codigo,
        proveedor_id,
        proveedor_nombre,
        descripcion,
        cantidad = 1,
        costo_unitario = 0,
        condicion = "CONTADO",
        sumar_stock = true,
        fecha,
        fecha_vencimiento,
      } = req.body;

      // Vencimiento (opcional, solo para compras a cuenta corriente): AAAA-MM-DD.
      let vencimiento = null;
      if (fecha_vencimiento) {
        const texto = String(fecha_vencimiento).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(texto) || Number.isNaN(Date.parse(`${texto}T00:00:00Z`))) {
          const err = new Error("La fecha de vencimiento no es válida");
          err.statusCode = 400;
          throw err;
        }
        if (condicion === "CTA_CTE") vencimiento = texto;
      }

      const cant = cantidadValida(cantidad);
      const unit = Number(costo_unitario) || 0;
      const total = Number((cant * unit).toFixed(2));

      if (!descripcion || !String(descripcion).trim() || total <= 0) {
        const err = new Error("Descripción y costo mayor a 0 son obligatorios");
        err.statusCode = 400;
        throw err;
      }

      await connection.beginTransaction();

      let result;
      try {
        const valores = [
          req.tallerId,
          proveedor_id || null,
          proveedor_nombre || "Proveedor general",
          stock_item_id || null,
          codigo ? String(codigo).trim() : null,
          String(descripcion).trim(),
          cant,
          unit,
          total,
          condicion,
          fecha || null,
        ];
        try {
          [result] = await connection.query(
            `INSERT INTO compras_proveedor (taller_id, proveedor_id, proveedor_nombre, stock_item_id, codigo, descripcion, cantidad, costo_unitario, total, condicion, fecha, fecha_vencimiento)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, ${enAR("NOW()")}), ?)`,
            [...valores, vencimiento],
          );
        } catch (errCol) {
          // Si la base todavía no tiene la columna (script agregar-vencimiento-compras.sql), la compra se guarda igual.
          if (errCol?.code !== "ER_BAD_FIELD_ERROR") throw errCol;
          [result] = await connection.query(
            `INSERT INTO compras_proveedor (taller_id, proveedor_id, proveedor_nombre, stock_item_id, codigo, descripcion, cantidad, costo_unitario, total, condicion, fecha)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, ${enAR("NOW()")}))`,
            valores,
          );
        }
      } catch (err) {
        if (err?.code === "ER_NO_SUCH_TABLE") {
          await connection.rollback();
          return res.status(201).json({
            status: "success",
            data: { id: Date.now(), total },
          });
        }
        throw err;
      }

      if (sumar_stock) {
        if (stock_item_id) {
          await connection.query(
            `UPDATE repuestos_stock
             SET stock_actual = stock_actual + ?,
                 precio_costo = CASE WHEN ? > 0 THEN ? ELSE precio_costo END
             WHERE id = ? AND taller_id = ?`,
            [cant, unit, unit, stock_item_id, req.tallerId],
          );
        } else if (codigo) {
          await connection.query(
            `UPDATE repuestos_stock
             SET stock_actual = stock_actual + ?,
                 precio_costo = CASE WHEN ? > 0 THEN ? ELSE precio_costo END
             WHERE codigo = ? AND taller_id = ?`,
            [cant, unit, unit, String(codigo).trim(), req.tallerId],
          );
        }
      }

      if (condicion === "CTA_CTE" && proveedor_id) {
        await connection.query(
          "UPDATE proveedores SET saldo = saldo + ? WHERE id = ? AND taller_id = ?",
          [total, proveedor_id, req.tallerId],
        );
      }

      await connection.commit();
      return res.status(201).json({
        status: "success",
        data: { id: result.insertId, total },
      });
    } catch (error) {
      try {
        await connection.rollback();
      } catch {
        // Ignora error de rollback si no había transacción activa
      }
      next(error);
    } finally {
      connection.release();
    }
  }

  async listarVentasMostrador(req, res, next) {
    try {
      const [rows] = await pool.query(
        "SELECT * FROM ventas_mostrador WHERE taller_id = ? ORDER BY fecha DESC, id DESC",
        [req.tallerId],
      );
      // Cada venta trae su comprobante de ARCA si ya fue facturada.
      let comprobantes = [];
      if (rows.length > 0) {
        try {
          [comprobantes] = await pool.query(
            `SELECT id, venta_mostrador_id, cbte_tipo, pto_vta, cbte_nro, importe_total, cae, cae_vto, estado
               FROM comprobantes_arca
              WHERE taller_id = ? AND ${arcaService.VIGENTE} AND venta_mostrador_id IN (?)
              ORDER BY id`,
            [req.tallerId, rows.map((r) => r.id)],
          );
        } catch (e) {
          if (e?.code !== "ER_NO_SUCH_TABLE" && e?.code !== "ER_BAD_FIELD_ERROR") throw e;
        }
      }
      // Queda el último de cada venta; si es una nota de crédito, la venta está sin facturar.
      const porVenta = new Map(comprobantes.map((c) => [Number(c.venta_mostrador_id), arcaService.NOTAS.includes(Number(c.cbte_tipo)) ? null : arcaService.formatearComprobante(c)]));
      return res.status(200).json({
        status: "success",
        data: rows.map((r) => ({ ...r, comprobante_arca: porVenta.get(Number(r.id)) || null })),
      });
    } catch (error) {
      if (error?.code === "ER_NO_SUCH_TABLE") {
        return res.status(200).json({ status: "success", data: [] });
      }
      next(error);
    }
  }

  // Emite la factura electrónica (ARCA) de una venta de mostrador, con el mismo motor que las órdenes.
  async facturarVentaMostrador(req, res, next) {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        const err = new Error("ID inválido");
        err.statusCode = 400;
        throw err;
      }
      const [[venta]] = await pool.query(
        "SELECT id, codigo, cliente_nombre, descripcion, cantidad, total FROM ventas_mostrador WHERE id = ? AND taller_id = ?",
        [id, req.tallerId],
      );
      if (!venta) {
        const err = new Error("Venta no encontrada");
        err.statusCode = 404;
        throw err;
      }
      const total = Number(venta.total || 0);
      const comprobante = await arcaService.emitirComprobante(req.tallerId, {
        venta_mostrador_id: id,
        cbte_tipo: req.body?.cbte_tipo,
        doc_tipo: req.body?.doc_tipo || 99,
        doc_nro: req.body?.doc_nro || "0",
        importe_total: total,
        receptor_nombre: req.body?.receptor_nombre || venta.cliente_nombre,
        descripcion_general: `Venta de mostrador N° ${id}: ${venta.descripcion}`,
        detalle: [{ codigo: venta.codigo, descripcion: venta.descripcion, cantidad: venta.cantidad, subtotal: total }],
      });
      return res.status(201).json({
        status: "success",
        message: comprobante.simulado
          ? `Comprobante DE PRUEBA #${comprobante.cbte_nro} emitido (sin validez fiscal)`
          : `Comprobante #${comprobante.cbte_nro} emitido (CAE: ${comprobante.cae})`,
        data: comprobante,
      });
    } catch (error) {
      next(error);
    }
  }

  async crearVentaMostrador(req, res, next) {
    const connection = await pool.getConnection();
    try {
      const {
        stock_item_id,
        codigo,
        cliente_nombre = "Consumidor Final",
        patente,
        descripcion,
        cantidad = 1,
        precio_unitario = 0,
        metodo_pago = "EFECTIVO",
        condicion = "CONTADO",
        descontar_stock = true,
        fecha,
        facturar_arca,
        cbte_tipo,
        doc_tipo,
        doc_nro,
      } = req.body;

      const cant = cantidadValida(cantidad);
      const unit = Number(precio_unitario) || 0;
      const total = Number((cant * unit).toFixed(2));

      if (!descripcion || !String(descripcion).trim() || total <= 0) {
        const err = new Error("Producto y precio mayor a 0 son obligatorios");
        err.statusCode = 400;
        throw err;
      }

      await connection.beginTransaction();

      let result;
      try {
        [result] = await connection.query(
          `INSERT INTO ventas_mostrador (taller_id, stock_item_id, codigo, cliente_nombre, patente, descripcion, cantidad, precio_unitario, total, metodo_pago, condicion, fecha)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, ${enAR("NOW()")}))`,
          [
            req.tallerId,
            stock_item_id || null,
            codigo ? String(codigo).trim() : null,
            String(cliente_nombre || "Consumidor Final").trim(),
            patente ? String(patente).trim().toUpperCase() : null,
            String(descripcion).trim(),
            cant,
            unit,
            total,
            metodo_pago,
            condicion,
            fecha || null,
          ],
        );
      } catch (err) {
        if (err?.code === "ER_NO_SUCH_TABLE") {
          await connection.rollback();
          return res.status(201).json({
            status: "success",
            data: { id: Date.now(), total },
          });
        }
        throw err;
      }

      if (descontar_stock) {
        if (stock_item_id) {
          await connection.query(
            `UPDATE repuestos_stock
             SET stock_actual = GREATEST(0, stock_actual - ?)
             WHERE id = ? AND taller_id = ? AND UPPER(COALESCE(tipo, 'REPUESTO')) <> 'MANO_DE_OBRA'`,
            [cant, stock_item_id, req.tallerId],
          );
        } else if (codigo) {
          await connection.query(
            `UPDATE repuestos_stock
             SET stock_actual = GREATEST(0, stock_actual - ?)
             WHERE codigo = ? AND taller_id = ? AND UPPER(COALESCE(tipo, 'REPUESTO')) <> 'MANO_DE_OBRA'`,
            [cant, String(codigo).trim(), req.tallerId],
          );
        }
      }

      // Venta a cuenta corriente: queda el cargo en la cuenta del cliente (misma transacción).
      if (condicion === "CTA_CTE") {
        try {
          await connection.query(
            `INSERT INTO cuenta_corriente_mov (taller_id, fecha, entidad, tipo, monto, notas)
             VALUES (?, COALESCE(?, ${enAR("NOW()")}), ?, 'CARGO_CLIENTE', ?, ?)`,
            [
              req.tallerId,
              fecha || null,
              String(cliente_nombre || "Consumidor Final").trim().slice(0, 150),
              total,
              `Venta mostrador: ${String(descripcion).trim()}`.slice(0, 255),
            ],
          );
        } catch (e) {
          if (e?.code !== "ER_NO_SUCH_TABLE") throw e;
        }
      }

      await connection.commit();

      // La venta ya quedó guardada (commit de arriba). Si la factura no se puede emitir,
      // la venta NO se pierde ni se reporta como error: se devuelve con una advertencia.
      let comprobanteArca = null;
      let advertenciaArca = null;
      if (facturar_arca) {
        try {
          comprobanteArca = await arcaService.emitirComprobante(req.tallerId, {
            venta_mostrador_id: result.insertId,
            cbte_tipo,
            doc_tipo: doc_tipo || 99,
            doc_nro: doc_nro || "0",
            importe_total: total,
            receptor_nombre: cliente_nombre,
            descripcion_general: String(descripcion).trim(),
            detalle: [{ codigo, descripcion: String(descripcion).trim(), cantidad: cant, subtotal: total }],
          });
        } catch (errArca) {
          advertenciaArca = `La venta se registró, pero no se emitió el comprobante: ${errArca.message}`;
        }
      }

      return res.status(201).json({
        status: "success",
        data: {
          id: result.insertId,
          total,
          comprobante_arca: comprobanteArca,
          advertencia_arca: advertenciaArca,
        },
      });
    } catch (error) {
      try {
        await connection.rollback();
      } catch {
        // Ignora error de rollback si no había transacción activa
      }
      next(error);
    } finally {
      connection.release();
    }
  }

  // === 4. RECORDATORIOS DE PRÓXIMO SERVICE ===
  async listarRecordatorios(req, res, next) {
    try {
      const [rows] = await pool.query(
        `SELECT r.*, v.patente, v.marca, v.modelo, c.nombre_completo AS cliente_nombre, c.telefono AS cliente_telefono
         FROM recordatorios_service r
         JOIN vehiculos v ON r.vehiculo_id = v.id
         JOIN clientes c ON v.cliente_id = c.id
         WHERE r.taller_id = ?
         ORDER BY r.contactado ASC, r.fecha_recordatorio ASC`,
        [req.tallerId],
      );
      return res.status(200).json({ status: "success", data: rows });
    } catch (error) {
      next(error);
    }
  }

  async crearRecordatorio(req, res, next) {
    try {
      const { patente, fecha_recordatorio, km_proximo, motivo } = req.body;
      if (!patente || !fecha_recordatorio) {
        const err = new Error(
          "Patente y fecha de recordatorio son obligatorias",
        );
        err.statusCode = 400;
        throw err;
      }

      const [[vehiculo]] = await pool.query(
        "SELECT id FROM vehiculos WHERE patente = ? AND taller_id = ? LIMIT 1",
        [patente.trim().toUpperCase(), req.tallerId],
      );

      if (!vehiculo) {
        const err = new Error(
          "No se encontró un vehículo con esa patente en el taller",
        );
        err.statusCode = 404;
        throw err;
      }

      const [result] = await pool.query(
        `INSERT INTO recordatorios_service (taller_id, vehiculo_id, fecha_recordatorio, km_proximo, motivo)
         VALUES (?, ?, ?, ?, ?)`,
        [
          req.tallerId,
          vehiculo.id,
          fecha_recordatorio,
          km_proximo ? Number(km_proximo) : null,
          motivo || "Service de mantenimiento / Cambio de aceite",
        ],
      );

      return res
        .status(201)
        .json({ status: "success", data: { id: result.insertId } });
    } catch (error) {
      next(error);
    }
  }

  async marcarRecordatorioContactado(req, res, next) {
    try {
      await pool.query(
        "UPDATE recordatorios_service SET contactado = 1 WHERE id = ? AND taller_id = ?",
        [req.params.id, req.tallerId],
      );
      return res
        .status(200)
        .json({ status: "success", message: "Marcado como contactado" });
    } catch (error) {
      next(error);
    }
  }

  // === 5. CONFIGURACIÓN DE MI TALLER ===
  async obtenerMiTaller(req, res, next) {
    try {
      const [[taller]] = await pool.query(
        "SELECT * FROM talleres WHERE id = ?",
        [req.tallerId],
      );

      // Nunca devolver el certificado ni la clave privada de ARCA al navegador:
      // este endpoint lo consulta cualquier usuario logueado, mecánicos incluidos.
      if (taller) {
        const { arca_cert_pem, arca_key_pem, ...tallerSeguro } = taller;
        tallerSeguro.arca_configurado = Boolean(arca_cert_pem && arca_key_pem) || Boolean(require("../services/arca.ws").credenciales(tallerSeguro.arca_ambiente));
        // El panel lo usa para saber si se puede emitir (certificado cargado o modo de prueba).
        tallerSeguro.arca_simulacion = ARCA_SIMULAR;
        return res.status(200).json({ status: "success", data: tallerSeguro });
      }

      return res.status(200).json({ status: "success", data: taller });
    } catch (error) {
      next(error);
    }
  }

  async actualizarMiTaller(req, res, next) {
    try {
      const body = req.body || {};
      const {
        nombre,
        telefono,
        direccion,
        horarios,
        logo_url,
        descripcion_servicios,
        cuit,
        condicion_iva,
        pto_vta,
        arca_ambiente,
      } = body;

      let finalLogoUrl;
      if (req.file?.buffer) {
        finalLogoUrl = await subirBufferACloudinary(
          req.file.buffer,
          "gestorcar/logos",
        );
      } else if (logo_url !== undefined) {
        finalLogoUrl = logo_url ? String(logo_url).trim() : null;
      }

      const ptoVtaNum =
        pto_vta !== undefined && pto_vta !== "" && pto_vta !== null
          ? Number(pto_vta)
          : null;

      await require("../services/arca-activacion.service").antesDeCambiarCuit(req.tallerId, cuit, req.user?.rol);

      // Desde acá el ambiente lo cambia solo la consola central. El taller lo activa con
      // «Probar y activar» (trámites), que antes verifica la conexión y el CUIT.
      const ambienteValido =
        req.user?.rol === "SUPERADMIN" && (arca_ambiente === "PROD" || arca_ambiente === "HOMO")
          ? arca_ambiente
          : null;

      await pool.query(
        `UPDATE talleres
         SET nombre = COALESCE(?, nombre),
             telefono = ?,
             direccion = ?,
             horarios = ?,
             logo_url = CASE WHEN ? THEN ? ELSE logo_url END,
             descripcion_servicios = ?,
             cuit = COALESCE(?, cuit),
             condicion_iva = COALESCE(?, condicion_iva),
             pto_vta = COALESCE(?, pto_vta),
             arca_ambiente = COALESCE(?, arca_ambiente)
         WHERE id = ?`,
        [
          nombre ? String(nombre).trim() : null,
          telefono || null,
          direccion || null,
          horarios || null,
          finalLogoUrl !== undefined ? 1 : 0,
          finalLogoUrl ?? null,
          descripcion_servicios || null,
          cuit !== undefined ? String(cuit).replace(/\D/g, "") || null : null,
          condicion_iva ? String(condicion_iva).trim() : null,
          ptoVtaNum,
          ambienteValido,
          req.tallerId,
        ],
      );

      return res.status(200).json({
        status: "success",
        message: "Datos del taller actualizados",
        data:
          finalLogoUrl !== undefined ? { logo_url: finalLogoUrl } : undefined,
      });
    } catch (error) {
      next(error);
    }
  }

  async listarPagosPorFecha(req, res, next) {
    try {
      const fecha = req.query.fecha || hoyAR();
      const [rows] = await pool.query(
        `SELECT 
          p.id,
          p.orden_id,
          p.monto,
          p.metodo_pago,
          p.notas,
          p.created_at,
          v.patente,
          c.nombre_completo AS cliente_nombre
         FROM pagos p
         INNER JOIN ordenes_trabajo o ON p.orden_id = o.id
         INNER JOIN vehiculos v ON o.vehiculo_id = v.id
         INNER JOIN clientes c ON v.cliente_id = c.id
         WHERE o.taller_id = ?
           AND p.deleted_at IS NULL
           AND DATE(${enAR("p.created_at")}) = ?
         ORDER BY p.created_at DESC`,
        [req.tallerId, fecha],
      );

      // Las ventas de mostrador al contado también son ingresos de caja. Se piden aparte
      // (no con UNION) porque esas tablas usan collations distintas.
      let ventas = [];
      try {
        const [filas] = await pool.query(
          `SELECT id, descripcion, cliente_nombre, patente, total, metodo_pago, created_at
             FROM ventas_mostrador
            WHERE taller_id = ? AND condicion = 'CONTADO' AND fecha = ?
            ORDER BY id DESC`,
          [req.tallerId, fecha],
        );
        ventas = filas.map((v) => ({
          id: `vm-${v.id}`,
          orden_id: null,
          monto: v.total,
          metodo_pago: v.metodo_pago,
          notas: `Venta mostrador: ${v.descripcion}`,
          created_at: v.created_at,
          patente: v.patente || null,
          cliente_nombre: v.cliente_nombre || "Mostrador",
          origen: "MOSTRADOR",
        }));
      } catch (error) {
        if (error?.code !== "ER_NO_SUCH_TABLE") throw error;
      }

      const data = [...rows, ...ventas].sort(
        (a, b) => new Date(b.created_at) - new Date(a.created_at),
      );
      return res.status(200).json({ status: "success", data });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new GestionController();
