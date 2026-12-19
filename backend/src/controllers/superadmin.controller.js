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

class SuperAdminController {
  async listarTalleres(req, res, next) {
    try {
      const [rows] = await pool.query(`
        SELECT 
          t.*,
          (SELECT COUNT(*) FROM usuarios u WHERE u.taller_id = t.id) AS total_usuarios,
          (SELECT COUNT(*) FROM ordenes_trabajo o WHERE o.taller_id = t.id) AS total_ordenes
        FROM talleres t
        ORDER BY t.id DESC
      `);
      // El certificado y la clave privada de ARCA no salen del servidor.
      const paginas = await paginaTaller.mapa();
      const conDemo = await demoTaller.talleresConDemo();
      const data = rows.map(
        // eslint-disable-next-line no-unused-vars
        ({ arca_cert_pem, arca_key_pem, ...resto }) => ({
          ...resto,
          pagina: paginas[Number(resto.id)] || null,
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
