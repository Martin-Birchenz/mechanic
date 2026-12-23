const pool = require("../config/db");

class ClienteVehiculoRepository {
  async findByPatente(tallerId, patente) {
    const query = `
      SELECT 
        v.id AS vehiculo_id,
        v.patente,
        v.marca,
        v.modelo,
        v.anio,
        v.kilometraje,
        v.foto_url,
        c.id AS cliente_id,
        -- Número correlativo DENTRO del taller (el id es global entre todos los talleres).
        (SELECT COUNT(*) FROM vehiculos v2 WHERE v2.taller_id = v.taller_id AND v2.id <= v.id) AS vehiculo_numero,
        (SELECT COUNT(*) FROM clientes c2 WHERE c2.taller_id = c.taller_id AND c2.id <= c.id) AS cliente_numero,
        c.nombre_completo AS cliente_nombre,
        c.telefono AS cliente_telefono,
        c.email AS cliente_email
      FROM vehiculos v
      INNER JOIN clientes c ON v.cliente_id = c.id
      WHERE v.taller_id = ? AND v.patente = ? AND v.deleted_at IS NULL AND c.deleted_at IS NULL
      LIMIT 1
    `;
    const [rows] = await pool.execute(query, [tallerId, patente]);
    return rows[0] || null;
  }

  async findById(tallerId, vehiculoId) {
    const query = `
      SELECT 
        v.id AS vehiculo_id,
        v.patente,
        v.marca,
        v.modelo,
        v.anio,
        v.kilometraje,
        v.foto_url,
        c.id AS cliente_id,
        c.nombre_completo AS cliente_nombre,
        c.telefono AS cliente_telefono,
        c.email AS cliente_email
      FROM vehiculos v
      INNER JOIN clientes c ON v.cliente_id = c.id
      WHERE v.taller_id = ? AND v.id = ? AND v.deleted_at IS NULL AND c.deleted_at IS NULL
      LIMIT 1
    `;
    const [rows] = await pool.execute(query, [tallerId, vehiculoId]);
    return rows[0] || null;
  }

  async findHistorialByVehiculoId(tallerId, vehiculoId) {
    const query = `
      SELECT 
        ot.id AS ot_id,
        ot.estado,
        ot.falla_declarada,
        ot.diagnostico_tecnico,
        ot.kilometraje_ingreso,
        ot.total_final,
        ot.fecha_ingreso,
        ot.fecha_entrega,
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
        ) AS repuestos
      FROM ordenes_trabajo ot
      WHERE ot.taller_id = ? AND ot.vehiculo_id = ? AND ot.deleted_at IS NULL
      ORDER BY ot.fecha_ingreso DESC
    `;
    const [rows] = await pool.execute(query, [tallerId, vehiculoId]);
    return rows;
  }

  async createClienteVehiculoTransaccional(tallerId, data) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      let clienteId = data.cliente_id;
      if (clienteId) {
        const [existe] = await connection.execute(
          `SELECT id FROM clientes WHERE id = ? AND taller_id = ? AND deleted_at IS NULL`,
          [clienteId, tallerId],
        );
        if (existe.length === 0) {
          const error = new Error("Cliente no encontrado");
          error.statusCode = 404;
          throw error;
        }
      } else {
        const [clienteResult] = await connection.execute(
          `INSERT INTO clientes (taller_id, nombre_completo, telefono, email) VALUES (?, ?, ?, ?)`,
          [tallerId, data.nombre_completo, data.telefono, data.email || null],
        );
        clienteId = clienteResult.insertId;
      }

      const [vehiculoResult] = await connection.execute(
        `INSERT INTO vehiculos (taller_id, cliente_id, patente, marca, modelo, anio, kilometraje, foto_url) 
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          tallerId,
          clienteId,
          data.patente,
          data.marca,
          data.modelo,
          data.anio || null,
          data.kilometraje || 0,
          data.foto_url || null,
        ],
      );

      await connection.commit();
      return { clienteId, vehiculoId: vehiculoResult.insertId };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async updateClienteVehiculoTransaccional(tallerId, vehiculoId, data) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      await connection.execute(
        `UPDATE clientes
         SET nombre_completo = ?, telefono = ?, email = ?
         WHERE id = ? AND taller_id = ? AND deleted_at IS NULL`,
        [
          data.nombre_completo,
          data.telefono,
          data.email || null,
          data.cliente_id,
          tallerId,
        ],
      );

      await connection.execute(
        `UPDATE vehiculos
         SET patente = ?, marca = ?, modelo = ?, anio = ?, kilometraje = ?, foto_url = ?
         WHERE id = ? AND taller_id = ? AND deleted_at IS NULL`,
        [
          data.patente,
          data.marca,
          data.modelo,
          data.anio || null,
          data.kilometraje ?? 0,
          data.foto_url || null,
          vehiculoId,
          tallerId,
        ],
      );

      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  // Cuenta del cliente: todo lo que se le hizo, lo que pagó y lo que debe (todas sus unidades juntas).
  async resumenEconomicoCliente(tallerId, clienteId) {
    const [[cliente]] = await pool.query(
      `SELECT id, nombre_completo, telefono, email, created_at,
              (SELECT COUNT(*) FROM clientes c2 WHERE c2.taller_id = clientes.taller_id AND c2.id <= clientes.id) AS numero
         FROM clientes
        WHERE id = ? AND taller_id = ? AND deleted_at IS NULL`,
      [clienteId, tallerId],
    );
    if (!cliente) return null;

    const [ordenes] = await pool.query(
      `SELECT ot.id, ot.estado, ot.falla_declarada, ot.total_final, ot.fecha_ingreso, ot.fecha_entrega,
              v.patente, v.marca, v.modelo,
              COALESCE((SELECT SUM(p.monto) FROM pagos p
                         WHERE p.orden_id = ot.id AND p.deleted_at IS NULL), 0) AS pagado
         FROM ordenes_trabajo ot
         INNER JOIN vehiculos v ON v.id = ot.vehiculo_id
        WHERE ot.taller_id = ? AND v.cliente_id = ? AND ot.deleted_at IS NULL
        ORDER BY ot.fecha_ingreso DESC, ot.id DESC
        LIMIT 300`,
      [tallerId, clienteId],
    );

    const [pagos] = await pool.query(
      `SELECT p.id, p.orden_id, p.monto, p.metodo_pago, p.notas, p.created_at, v.patente
         FROM pagos p
         INNER JOIN ordenes_trabajo ot ON ot.id = p.orden_id
         INNER JOIN vehiculos v ON v.id = ot.vehiculo_id
        WHERE p.taller_id = ? AND v.cliente_id = ? AND p.deleted_at IS NULL AND ot.deleted_at IS NULL
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT 30`,
      [tallerId, clienteId],
    );

    let servicios = [];
    try {
      [servicios] = await pool.query(
        `SELECT r.id, r.fecha_recordatorio, r.km_proximo, r.motivo, v.patente
           FROM recordatorios_service r
           INNER JOIN vehiculos v ON v.id = r.vehiculo_id
          WHERE r.taller_id = ? AND v.cliente_id = ? AND v.deleted_at IS NULL AND r.contactado = 0
          ORDER BY r.fecha_recordatorio ASC
          LIMIT 3`,
        [tallerId, clienteId],
      );
    } catch (err) {
      if (err?.code !== "ER_NO_SUCH_TABLE") throw err;
    }

    return { cliente, ordenes, pagos, servicios };
  }
}

module.exports = new ClienteVehiculoRepository();
