const pool = require("../config/db");

class PortalRepository {
  async findTallerBySlug(slug) {
    const [test] = await pool.query("SELECT id, nombre, slug FROM talleres");

    console.log("TODOS LOS TALLERES DESDE RENDER:", test);

    console.log("DIAGNOSTICO PORTAL:", {
      slug,
      database: process.env.DB_NAME,
      host: process.env.DB_HOST,
    });
    const [info] = await pool.query(`
  SELECT
    DATABASE() AS base,
    @@hostname AS servidor,
    @@port AS puerto,
    @@server_uuid AS server_uuid
`);

    console.log("IDENTIDAD MYSQL:", info[0]);
    const query = `
      SELECT id, nombre, telefono, direccion, slug, horarios, logo_url, descripcion_servicios
      FROM talleres
      WHERE LOWER(TRIM(slug)) = LOWER(TRIM(?))
        AND (activo = 1 OR is_active = 1 OR activo IS NULL)
        AND (tiene_portal_publico = 1 OR tiene_portal_publico IS NULL)
        AND deleted_at IS NULL
      LIMIT 1
    `;
    const [rows] = await pool.execute(query, [slug]);
    console.log("TALLER ENCONTRADO:", rows);
    return rows[0] || null;
  }

  async findEstadoVehiculoPublico(tallerId, patente) {
    const query = `
      SELECT 
        ot.id AS orden_id,
        ot.estado,
        ot.falla_declarada,
        ot.total_final,
        ot.fecha_ingreso,
        ot.fecha_entrega,
        v.patente,
        v.marca,
        v.modelo,
        c.nombre_completo AS cliente_nombre,
        c.telefono AS cliente_telefono,
        COALESCE((
          SELECT SUM(p.monto) 
          FROM pagos p 
          WHERE p.orden_id = ot.id AND p.deleted_at IS NULL
        ), 0) AS total_pagado,
        ROUND(ot.total_final - COALESCE((
          SELECT SUM(p.monto) 
          FROM pagos p 
          WHERE p.orden_id = ot.id AND p.deleted_at IS NULL
        ), 0), 2) AS saldo_pendiente,
        COALESCE(
          (SELECT JSON_ARRAYAGG(
            JSON_OBJECT(
              'descripcion', r.descripcion,
              'cantidad', r.cantidad,
              'precio_unitario', r.precio_unitario,
              'subtotal', r.subtotal
            )
          ) FROM ot_repuestos r WHERE r.orden_id = ot.id),
          JSON_ARRAY()
        ) AS trabajos_realizados
      FROM ordenes_trabajo ot
      INNER JOIN vehiculos v ON ot.vehiculo_id = v.id
      INNER JOIN clientes c ON v.cliente_id = c.id
      WHERE ot.taller_id = ? 
        AND REPLACE(UPPER(TRIM(v.patente)), ' ', '') = REPLACE(UPPER(TRIM(?)), ' ', '')
        AND ot.deleted_at IS NULL
        AND v.deleted_at IS NULL
      ORDER BY ot.fecha_ingreso DESC
      LIMIT 1
    `;
    const [rows] = await pool.execute(query, [tallerId, patente]);
    const row = rows[0];
    if (!row) return null;

    return {
      ...row,
      trabajos_realizados:
        typeof row.trabajos_realizados === "string"
          ? JSON.parse(row.trabajos_realizados)
          : row.trabajos_realizados || [],
    };
  }
}

module.exports = new PortalRepository();
