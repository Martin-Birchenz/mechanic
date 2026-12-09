const pool = require("../config/db");

class PortalRepository {
  async findTallerBySlug(slug) {
    // color_marca y mensaje_bienvenida vienen de la migración migrar-tema-portal.js.
    // Si todavía no se corrió, el portal sigue andando con el diseño estándar.
    const consulta = (columnasTema) => `
      SELECT id, nombre, telefono, direccion, slug, horarios, logo_url, descripcion_servicios${columnasTema}
      FROM talleres
      WHERE LOWER(TRIM(slug)) = LOWER(TRIM(?))
        AND (activo = 1 OR is_active = 1 OR activo IS NULL)
        AND (tiene_portal_publico = 1 OR tiene_portal_publico IS NULL)
        AND deleted_at IS NULL
      LIMIT 1
    `;
    let rows;
    try {
      [rows] = await pool.execute(consulta(", color_marca, mensaje_bienvenida"), [slug]);
    } catch (error) {
      if (error?.code !== "ER_BAD_FIELD_ERROR") throw error;
      [rows] = await pool.execute(consulta(""), [slug]);
    }
    return rows[0] || null;
  }

  // `condicion` es SIEMPRE un fragmento fijo definido en este archivo (nunca texto del usuario);
  // los valores del usuario viajan en `params`.
  async _buscarOrden(tallerId, condicion, params) {
    const query = `
      SELECT 
        ot.id AS orden_id,
        ot.vehiculo_id,
        ot.estado,
        ot.falla_declarada,
        ot.total_final,
        ot.fecha_ingreso,
        ot.fecha_entrega,
        v.patente,
        v.marca,
        v.modelo,
        v.foto_url,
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
        ) AS trabajos_realizados,
        COALESCE(
          (SELECT JSON_ARRAYAGG(
            JSON_OBJECT(
              'id', f.id,
              'url', f.url,
              'etiqueta', f.etiqueta
            )
          ) FROM ot_fotos f WHERE f.orden_id = ot.id AND f.taller_id = ot.taller_id),
          JSON_ARRAY()
        ) AS fotos
      FROM ordenes_trabajo ot
      INNER JOIN vehiculos v ON ot.vehiculo_id = v.id
      INNER JOIN clientes c ON v.cliente_id = c.id
      WHERE ot.taller_id = ?
        AND ${condicion}
        AND ot.deleted_at IS NULL
        AND v.deleted_at IS NULL
      ORDER BY ot.fecha_ingreso DESC
      LIMIT 1
    `;
    const [rows] = await pool.execute(query, [tallerId, ...params]);
    const row = rows[0];
    if (!row) return null;

    const trabajos =
      typeof row.trabajos_realizados === "string"
        ? JSON.parse(row.trabajos_realizados)
        : row.trabajos_realizados || [];

    const fotos =
      typeof row.fotos === "string" ? JSON.parse(row.fotos) : row.fotos || [];

    return {
      ...row,
      trabajos_realizados: trabajos,
      fotos,
    };
  }

  // Última orden del vehículo con esa patente (la consulta pública por patente).
  async findEstadoVehiculoPublico(tallerId, patente) {
    return this._buscarOrden(
      tallerId,
      "REPLACE(UPPER(TRIM(v.patente)), ' ', '') = REPLACE(UPPER(TRIM(?)), ' ', '')",
      [patente],
    );
  }

  // Orden identificada por su token público (el link que recibe el cliente).
  async findOrdenPorToken(tallerId, token) {
    return this._buscarOrden(tallerId, "ot.token_publico = ?", [token]);
  }
}

module.exports = new PortalRepository();
