const pool = require("../config/db");

function parseJsonArray(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

class OTRepository {
  async createOTTransaccional(tallerId, data) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      // 1. Calcular total de repuestos
      let totalRepuestos = 0;
      const repuestosList = Array.isArray(data.repuestos) ? data.repuestos : [];
      const repuestosConSubtotal = repuestosList.map((r) => {
        const cantidad = Number(r.cantidad || 0);
        const precioUnitario = Number(r.precio_unitario || 0);
        const costoUnitario = Number(r.costo_unitario || 0);
        const subtotal = Number((cantidad * precioUnitario).toFixed(2));
        totalRepuestos += subtotal;
        return {
          ...r,
          codigo: r?.codigo ? String(r.codigo).trim() : null,
          stock_item_id: r?.stock_item_id ? Number(r.stock_item_id) : null,
          cantidad,
          costo_unitario: costoUnitario,
          precio_unitario: precioUnitario,
          subtotal,
        };
      });

      const totalManoObra = Number(data.total_mano_obra || 0);
      const totalFinal = Number((totalRepuestos + totalManoObra).toFixed(2));

      // 2. Insertar Orden de Trabajo
      const insertOTQuery = `
        INSERT INTO ordenes_trabajo (
          taller_id, vehiculo_id, falla_declarada, diagnostico_tecnico,
          kilometraje_ingreso, total_mano_obra, total_repuestos, total_final, estado
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'INGRESADO')
      `;
      const [otResult] = await connection.execute(insertOTQuery, [
        tallerId,
        data.vehiculo_id,
        data.falla_declarada,
        data.diagnostico_tecnico || null,
        data.kilometraje_ingreso,
        totalManoObra,
        totalRepuestos,
        totalFinal,
      ]);
      const ordenId = otResult.insertId;

      // 3. Insertar repuestos asociados y descontar stock si corresponde
      for (const rep of repuestosConSubtotal) {
        let insertedWithCodigo = false;
        try {
          await connection.execute(
            `INSERT INTO ot_repuestos (orden_id, stock_item_id, codigo, descripcion, cantidad, costo_unitario, precio_unitario, subtotal)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              ordenId,
              rep.stock_item_id || null,
              rep.codigo || null,
              rep.descripcion,
              rep.cantidad,
              rep.costo_unitario,
              rep.precio_unitario,
              rep.subtotal,
            ],
          );
          insertedWithCodigo = true;
        } catch (err) {
          // Fallback si la tabla ot_repuestos aún no tiene columnas stock_item_id / codigo
          if (err?.code !== "ER_BAD_FIELD_ERROR") throw err;
        }

        if (!insertedWithCodigo) {
          await connection.execute(
            `INSERT INTO ot_repuestos (orden_id, descripcion, cantidad, costo_unitario, precio_unitario, subtotal)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
              ordenId,
              rep.descripcion,
              rep.cantidad,
              rep.costo_unitario,
              rep.precio_unitario,
              rep.subtotal,
            ],
          );
        }

        if (rep.cantidad > 0) {
          if (rep.stock_item_id) {
            await connection.execute(
              `UPDATE repuestos_stock
               SET stock_actual = GREATEST(0, stock_actual - ?)
               WHERE id = ? AND taller_id = ? AND UPPER(COALESCE(tipo, 'REPUESTO')) <> 'MANO_DE_OBRA'`,
              [rep.cantidad, rep.stock_item_id, tallerId],
            );
          } else if (rep.codigo) {
            await connection.execute(
              `UPDATE repuestos_stock
               SET stock_actual = GREATEST(0, stock_actual - ?)
               WHERE codigo = ? AND taller_id = ? AND UPPER(COALESCE(tipo, 'REPUESTO')) <> 'MANO_DE_OBRA'`,
              [rep.cantidad, rep.codigo, tallerId],
            );
          }
        }
      }

      // 4. Insertar fotos asociadas a la O.T. (si vienen)
      const fotosInsertadas = [];
      if (Array.isArray(data.fotos) && data.fotos.length > 0) {
        for (const foto of data.fotos) {
          const url =
            typeof foto === "string"
              ? foto.trim()
              : String(foto?.url || "").trim();
          if (!url) continue;
          const etiqueta =
            typeof foto === "object" && foto?.etiqueta
              ? String(foto.etiqueta).trim()
              : null;

          const [fotoRes] = await connection.execute(
            `INSERT INTO ot_fotos (taller_id, orden_id, url, etiqueta)
             VALUES (?, ?, ?, ?)`,
            [tallerId, ordenId, url, etiqueta],
          );
          fotosInsertadas.push({
            id: fotoRes.insertId,
            url,
            etiqueta,
          });
        }
      }

      // 5. Registrar anticipo si existe
      let pagoInicialId = null;
      const montoInicial =
        data.pago_inicial && Number(data.pago_inicial.monto) > 0
          ? Number(data.pago_inicial.monto)
          : 0;

      if (montoInicial > 0) {
        const [pagoResult] = await connection.execute(
          `INSERT INTO pagos (taller_id, orden_id, monto, metodo_pago, notas)
           VALUES (?, ?, ?, ?, ?)`,
          [
            tallerId,
            ordenId,
            montoInicial,
            data.pago_inicial.metodo_pago,
            data.pago_inicial.notas || "Anticipo de ingreso",
          ],
        );
        pagoInicialId = pagoResult.insertId;
      }

      // 6. Actualizar odómetro del vehículo
      await connection.execute(
        `UPDATE vehiculos SET kilometraje = ? WHERE id = ? AND taller_id = ?`,
        [data.kilometraje_ingreso, data.vehiculo_id, tallerId],
      );

      await connection.commit();
      return {
        ordenId,
        totalRepuestos,
        totalManoObra,
        totalFinal,
        pagoInicialId,
        montoPagado: montoInicial,
        saldoPendiente: Number((totalFinal - montoInicial).toFixed(2)),
        fotos: fotosInsertadas,
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async findById(tallerId, ordenId) {
    const queryConCodigo = `
      SELECT 
        ot.*,
        v.patente,
        v.marca,
        v.modelo,
        c.nombre_completo AS cliente_nombre,
        c.telefono AS cliente_telefono,
        COALESCE(
          (SELECT JSON_ARRAYAGG(
            JSON_OBJECT(
              'id', r.id,
              'stock_item_id', r.stock_item_id,
              'codigo', COALESCE(r.codigo, (SELECT s.codigo FROM repuestos_stock s WHERE s.id = r.stock_item_id AND s.taller_id = ot.taller_id)),
              'descripcion', r.descripcion,
              'cantidad', r.cantidad,
              'costo_unitario', r.costo_unitario,
              'precio_unitario', r.precio_unitario,
              'subtotal', r.subtotal
            )
          ) FROM ot_repuestos r WHERE r.orden_id = ot.id),
          JSON_ARRAY()
        ) AS repuestos,
        COALESCE(
          (SELECT JSON_ARRAYAGG(
            JSON_OBJECT(
              'id', p.id,
              'monto', p.monto,
              'metodo_pago', p.metodo_pago,
              'notas', p.notas,
              'fecha', p.created_at
            )
          ) FROM pagos p WHERE p.orden_id = ot.id AND p.deleted_at IS NULL),
          JSON_ARRAY()
        ) AS pagos,
        COALESCE(
          (SELECT JSON_ARRAYAGG(
            JSON_OBJECT(
              'id', f.id,
              'url', f.url,
              'etiqueta', f.etiqueta,
              'created_at', f.created_at
            )
          ) FROM ot_fotos f WHERE f.orden_id = ot.id AND f.taller_id = ot.taller_id),
          JSON_ARRAY()
        ) AS fotos,
        COALESCE((SELECT SUM(monto) FROM pagos WHERE orden_id = ot.id AND deleted_at IS NULL), 0) AS total_pagado
      FROM ordenes_trabajo ot
      INNER JOIN vehiculos v ON ot.vehiculo_id = v.id
      INNER JOIN clientes c ON v.cliente_id = c.id
      WHERE ot.id = ? AND ot.taller_id = ? AND ot.deleted_at IS NULL
      LIMIT 1
    `;

    const queryBase = `
      SELECT 
        ot.*,
        v.patente,
        v.marca,
        v.modelo,
        c.nombre_completo AS cliente_nombre,
        c.telefono AS cliente_telefono,
        COALESCE(
          (SELECT JSON_ARRAYAGG(
            JSON_OBJECT(
              'id', r.id,
              'descripcion', r.descripcion,
              'cantidad', r.cantidad,
              'costo_unitario', r.costo_unitario,
              'precio_unitario', r.precio_unitario,
              'subtotal', r.subtotal
            )
          ) FROM ot_repuestos r WHERE r.orden_id = ot.id),
          JSON_ARRAY()
        ) AS repuestos,
        COALESCE(
          (SELECT JSON_ARRAYAGG(
            JSON_OBJECT(
              'id', p.id,
              'monto', p.monto,
              'metodo_pago', p.metodo_pago,
              'notas', p.notas,
              'fecha', p.created_at
            )
          ) FROM pagos p WHERE p.orden_id = ot.id AND p.deleted_at IS NULL),
          JSON_ARRAY()
        ) AS pagos,
        COALESCE(
          (SELECT JSON_ARRAYAGG(
            JSON_OBJECT(
              'id', f.id,
              'url', f.url,
              'etiqueta', f.etiqueta,
              'created_at', f.created_at
            )
          ) FROM ot_fotos f WHERE f.orden_id = ot.id AND f.taller_id = ot.taller_id),
          JSON_ARRAY()
        ) AS fotos,
        COALESCE((SELECT SUM(monto) FROM pagos WHERE orden_id = ot.id AND deleted_at IS NULL), 0) AS total_pagado
      FROM ordenes_trabajo ot
      INNER JOIN vehiculos v ON ot.vehiculo_id = v.id
      INNER JOIN clientes c ON v.cliente_id = c.id
      WHERE ot.id = ? AND ot.taller_id = ? AND ot.deleted_at IS NULL
      LIMIT 1
    `;

    let rows;
    try {
      [rows] = await pool.execute(queryConCodigo, [ordenId, tallerId]);
    } catch (err) {
      if (err?.code === "ER_BAD_FIELD_ERROR") {
        [rows] = await pool.execute(queryBase, [ordenId, tallerId]);
      } else {
        throw err;
      }
    }

    if (!rows[0]) return null;

    const row = rows[0];
    const totalPagado = Number(row.total_pagado);
    const totalFinal = Number(row.total_final);
    const saldoPendiente = Number((totalFinal - totalPagado).toFixed(2));

    return {
      ...row,
      repuestos: parseJsonArray(row.repuestos),
      pagos: parseJsonArray(row.pagos),
      fotos: parseJsonArray(row.fotos),
      total_pagado: totalPagado,
      saldo_pendiente: saldoPendiente,
    };
  }

  async updateEstado(tallerId, ordenId, nuevoEstado) {
    const query = `
      UPDATE ordenes_trabajo 
      SET estado = ?, 
          fecha_entrega = CASE WHEN ? = 'ENTREGADO' THEN NOW() ELSE fecha_entrega END
      WHERE id = ? AND taller_id = ? AND deleted_at IS NULL
    `;
    const [result] = await pool.execute(query, [
      nuevoEstado,
      nuevoEstado,
      ordenId,
      tallerId,
    ]);
    return result.affectedRows > 0;
  }

  async registrarPago(tallerId, ordenId, data) {
    const query = `
      INSERT INTO pagos (taller_id, orden_id, monto, metodo_pago, notas)
      VALUES (?, ?, ?, ?, ?)
    `;
    const [result] = await pool.execute(query, [
      tallerId,
      ordenId,
      data.monto,
      data.metodo_pago,
      data.notas || null,
    ]);
    return result.insertId;
  }

  async findAllByTaller(tallerId) {
    const query = `
      SELECT 
        ot.*,
        v.patente,
        v.marca,
        v.modelo,
        c.nombre_completo AS cliente_nombre,
        c.telefono AS cliente_telefono,
        COALESCE((SELECT SUM(monto) FROM pagos WHERE orden_id = ot.id AND deleted_at IS NULL), 0) AS total_pagado,
        ROUND(ot.total_final - COALESCE((SELECT SUM(monto) FROM pagos WHERE orden_id = ot.id AND deleted_at IS NULL), 0), 2) AS saldo_pendiente
      FROM ordenes_trabajo ot
      INNER JOIN vehiculos v ON ot.vehiculo_id = v.id
      INNER JOIN clientes c ON v.cliente_id = c.id
      WHERE ot.taller_id = ? AND ot.deleted_at IS NULL
      ORDER BY ot.created_at DESC
    `;
    const [rows] = await pool.execute(query, [tallerId]);
    return rows;
  }

  async agregarFotos(tallerId, ordenId, fotos = []) {
    const orden = await this.findById(tallerId, ordenId);
    if (!orden) return null;

    const lista = Array.isArray(fotos) ? fotos : [];
    const insertadas = [];

    for (const foto of lista) {
      const url =
        typeof foto === "string" ? foto.trim() : String(foto?.url || "").trim();
      if (!url) continue;

      const etiqueta =
        typeof foto === "object" && foto?.etiqueta
          ? String(foto.etiqueta).trim()
          : null;

      const [res] = await pool.execute(
        `INSERT INTO ot_fotos (taller_id, orden_id, url, etiqueta)
         VALUES (?, ?, ?, ?)`,
        [tallerId, ordenId, url, etiqueta],
      );

      insertadas.push({
        id: res.insertId,
        url,
        etiqueta,
      });
    }

    return insertadas;
  }
}

module.exports = new OTRepository();
