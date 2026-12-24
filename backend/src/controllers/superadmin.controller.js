const bcrypt = require("bcryptjs");
const pool = require("../config/db");
const demoTaller = require("../services/demo-taller.service");
const paginaTaller = require("../services/pagina-taller.service");

function normalizarSlug(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

// Cómo viene usando el sistema un taller, según hace cuánto cargó su última orden.
function calcularSalud({ activo, dias_sin_ordenes: dias, antiguedad_dias: antiguedad }) {
  if (!Number(activo)) return "pausado";
  if (dias === null) return antiguedad > 14 ? "en_riesgo" : "nuevo";
  if (dias <= 7) return "activo";
  return dias <= 21 ? "en_riesgo" : "inactivo";
}

class SuperAdminController {
  async listarTalleres(req, res, next) {
    try {
      const conDemo = await demoTaller.talleresConDemo(); // crea demo_registros si falta: va antes de usarla
      // Las órdenes de la demo no cuentan como uso del taller
      const [rows] = await pool.query(`
        SELECT 
          t.*,
          TIMESTAMPDIFF(DAY, t.created_at, NOW()) AS antiguedad_dias,
          TIMESTAMPDIFF(DAY, uso.ultima, NOW()) AS dias_sin_ordenes,
          COALESCE(uso.d30, 0) AS ordenes_30d,
          COALESCE(uso.d60, 0) AS ordenes_30d_ant,
          (SELECT COUNT(*) FROM usuarios u WHERE u.taller_id = t.id) AS total_usuarios,
          (SELECT COUNT(*) FROM ordenes_trabajo o WHERE o.taller_id = t.id) AS total_ordenes
        FROM talleres t
        LEFT JOIN (
          SELECT o.taller_id, MAX(o.created_at) AS ultima,
                 SUM(o.created_at >= NOW() - INTERVAL 30 DAY) AS d30,
                 SUM(o.created_at < NOW() - INTERVAL 30 DAY AND o.created_at >= NOW() - INTERVAL 60 DAY) AS d60
          FROM ordenes_trabajo o
          LEFT JOIN demo_registros d ON d.taller_id = o.taller_id AND d.tabla = 'ordenes_trabajo' AND d.registro_id = o.id
          WHERE o.deleted_at IS NULL AND d.id IS NULL
          GROUP BY o.taller_id
        ) uso ON uso.taller_id = t.id
        ORDER BY t.id DESC
      `);
      // El certificado y la clave privada de ARCA no salen del servidor.
      const paginas = await paginaTaller.mapa();
      const data = rows.map(
        // eslint-disable-next-line no-unused-vars
        ({ arca_cert_pem, arca_key_pem, ...resto }) => ({
          ...resto,
          pagina: paginas[Number(resto.id)] || null,
          ordenes_30d: Number(resto.ordenes_30d),
          ordenes_30d_ant: Number(resto.ordenes_30d_ant),
          salud: calcularSalud(resto),
          tiene_demo: conDemo.has(Number(resto.id)),
          arca_configurado: Boolean(arca_cert_pem && arca_key_pem),
        }),
      );
      return res.status(200).json({ status: "success", data });
    } catch (error) {
      next(error);
    }
  }

  // Elegir la página pública del taller: automática, estándar o un diseño a medida.
  async elegirPagina(req, res, next) {
    try {
      const id = Number(req.params.id);
      const [[t]] = await pool.query("SELECT id FROM talleres WHERE id = ?", [id]);
      if (!t) {
        const err = new Error("Taller no encontrado.");
        err.statusCode = 404;
        throw err;
      }
      const pagina = await paginaTaller.guardar(id, req.body?.pagina);
      return res.status(200).json({ status: "success", data: { pagina } });
    } catch (error) {
      next(error);
    }
  }

  async cargarDemo(req, res, next) {
    try {
      const data = await demoTaller.cargar(await this._tallerExiste(req.params.id));
      return res.status(201).json({ status: "success", data });
    } catch (error) {
      next(error);
    }
  }

  async borrarDemo(req, res, next) {
    try {
      const data = await demoTaller.borrar(await this._tallerExiste(req.params.id));
      return res.status(200).json({ status: "success", data });
    } catch (error) {
      next(error);
    }
  }

  async _tallerExiste(idParam) {
    const id = Number(idParam);
    const [[t]] = await pool.query("SELECT id FROM talleres WHERE id = ?", [id]);
    if (!t) throw Object.assign(new Error("Taller no encontrado."), { statusCode: 404 });
    return id;
  }

  async crearTallerConAdmin(req, res, next) {
    const conn = await pool.getConnection();
    try {
      const {
        nombreTaller,
        slug,
        telefono,
        direccion,
        horarios,
        tienePortalPublico = true,
        adminNombre,
        adminEmail,
        adminPassword,
      } = req.body;

      if (!nombreTaller || !adminNombre || !adminEmail || !adminPassword) {
        const err = new Error(
          "Faltan campos obligatorios para crear el taller y su administrador",
        );
        err.statusCode = 400;
        throw err;
      }

      let baseSlug = normalizarSlug(slug || nombreTaller);
      if (!baseSlug) {
        baseSlug = `taller-${Date.now()}`;
      }

      const [cols] = await conn.query("SHOW COLUMNS FROM talleres");
      const colNames = cols.map((c) => c.Field);
      const portalFlag = tienePortalPublico ? 1 : 0;
      const telefonoClean = telefono ? String(telefono).trim() : "";

      await conn.beginTransaction();

      let tallerId = null;
      let cleanSlug = baseSlug;
      let inserted = false;

      for (let intento = 1; intento <= 20; intento += 1) {
        cleanSlug =
          intento === 1
            ? baseSlug.slice(0, 60)
            : `${baseSlug.slice(0, Math.max(1, 59 - String(intento).length))}-${intento}`;

        const fields = ["nombre", "slug"];
        const values = [nombreTaller.trim(), cleanSlug];

        if (colNames.includes("telefono")) {
          fields.push("telefono");
          values.push(telefonoClean);
        }
        if (colNames.includes("direccion")) {
          fields.push("direccion");
          values.push(direccion ? String(direccion).trim() : null);
        }
        if (colNames.includes("horarios")) {
          fields.push("horarios");
          values.push(horarios ? String(horarios).trim() : null);
        }
        if (colNames.includes("activo")) {
          fields.push("activo");
          values.push(1);
        }
        if (colNames.includes("is_active")) {
          fields.push("is_active");
          values.push(1);
        }
        if (colNames.includes("tiene_portal_publico")) {
          fields.push("tiene_portal_publico");
          values.push(portalFlag);
        }

        try {
          const placeholders = fields.map(() => "?").join(", ");
          const [tallerRes] = await conn.query(
            `INSERT INTO talleres (${fields.join(", ")}) VALUES (${placeholders})`,
            values,
          );
          tallerId = tallerRes.insertId;
          inserted = true;
          break;
        } catch (err) {
          if (err.code === "ER_DUP_ENTRY" && intento < 20) {
            continue;
          }
          throw err;
        }
      }

      if (!inserted || !tallerId) {
        const err = new Error(
          "No se pudo generar un slug único para el taller",
        );
        err.statusCode = 409;
        throw err;
      }

      const passwordHash = await bcrypt.hash(adminPassword, 10);

      await conn.query(
        `INSERT INTO usuarios (taller_id, nombre, email, password_hash, rol)
         VALUES (?, ?, ?, ?, 'ADMIN')`,
        [
          tallerId,
          adminNombre.trim(),
          adminEmail.toLowerCase().trim(),
          passwordHash,
        ],
      );

      await conn.commit();

      return res.status(201).json({
        status: "success",
        message: "Taller y cuenta de administrador creados correctamente",
        data: { id: tallerId, nombre: nombreTaller.trim(), slug: cleanSlug },
      });
    } catch (error) {
      await conn.rollback();
      next(error);
    } finally {
      conn.release();
    }
  }

  // Borra un taller y TODO lo suyo. Pide escribir el nombre exacto y no deja borrar el taller del propio superadmin.
  async eliminarTaller(req, res, next) {
    const id = Number(req.params.id);
    const conn = await pool.getConnection();
    try {
      const [[t]] = await conn.query("SELECT id, nombre FROM talleres WHERE id = ?", [id]);
      if (!t) throw Object.assign(new Error("Taller no encontrado."), { statusCode: 404 });
      if (String(req.body?.confirmar || "").trim() !== String(t.nombre).trim()) {
        throw Object.assign(new Error("Para eliminar, escribí el nombre exacto del taller."), { statusCode: 400 });
      }
      const [[sa]] = await conn.query("SELECT COUNT(*) AS n FROM usuarios WHERE taller_id = ? AND rol = 'SUPERADMIN'", [id]);
      if (Number(sa.n) > 0 || id === Number(req.user?.tallerId)) {
        throw Object.assign(new Error("Ese taller contiene una cuenta de superadmin y no se puede eliminar."), { statusCode: 409 });
      }

      // Todas las tablas que guardan datos por taller.
      const [tablas] = await conn.query(
        `SELECT c.TABLE_NAME AS t FROM information_schema.COLUMNS c
           JOIN information_schema.TABLES x ON x.TABLE_SCHEMA = c.TABLE_SCHEMA AND x.TABLE_NAME = c.TABLE_NAME AND x.TABLE_TYPE = 'BASE TABLE'
          WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME = 'taller_id' AND c.TABLE_NAME <> 'auditoria'`,
      );
      await conn.query("SET FOREIGN_KEY_CHECKS = 0");
      await conn.beginTransaction();
      // Tablas hijas que no llevan taller_id: se borran a través de su padre.
      const hijas = [
        ["ot_repuestos", "orden_id", "ordenes_trabajo"],
        ["ot_fotos", "orden_id", "ordenes_trabajo"],
        ["presupuesto_items", "presupuesto_id", "presupuestos"],
        ["paquete_servicio_items", "paquete_id", "paquetes_servicio"],
      ];
      for (const [hija, col, padre] of hijas) {
        try { await conn.query(`DELETE FROM ${hija} WHERE ${col} IN (SELECT id FROM ${padre} WHERE taller_id = ?)`, [id]); }
        catch (e) { if (!["ER_NO_SUCH_TABLE", "ER_BAD_FIELD_ERROR"].includes(e?.code)) throw e; }
      }
      let filas = 0;
      for (const { t: tabla } of tablas) {
        if (!/^[a-z0-9_]+$/i.test(tabla)) continue;
        const [r] = await conn.query(`DELETE FROM \`${tabla}\` WHERE taller_id = ?`, [id]);
        filas += Number(r.affectedRows || 0);
      }
      await conn.query("DELETE FROM talleres WHERE id = ?", [id]);
      await conn.commit();
      return res.status(200).json({ status: "success", data: { filas } });
    } catch (error) {
      try { await conn.rollback(); } catch { /* sin transacción */ }
      next(error);
    } finally {
      try { await conn.query("SET FOREIGN_KEY_CHECKS = 1"); } catch { /* conexión cerrada */ }
      conn.release();
    }
  }

  async toggleTaller(req, res, next) {
    try {
      const { id } = req.params;
      const { activo, tiene_portal_publico } = req.body;

      const activoVal = activo !== undefined ? (activo ? 1 : 0) : null;
      const portalVal =
        tiene_portal_publico !== undefined
          ? tiene_portal_publico
            ? 1
            : 0
          : null;

      await pool.query(
        `UPDATE talleres 
         SET activo = COALESCE(?, activo),
             is_active = COALESCE(?, is_active),
             tiene_portal_publico = COALESCE(?, tiene_portal_publico)
         WHERE id = ?`,
        [activoVal, activoVal, portalVal, id],
      );

      return res.status(200).json({
        status: "success",
        message: "Estado del taller actualizado",
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new SuperAdminController();
module.exports.calcularSalud = calcularSalud;
