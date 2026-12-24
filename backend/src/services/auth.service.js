const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const pool = require("../config/db");
const userRepository = require("../repositories/user.repository");
const correo = require("./correo.service");
const auditService = require("./audit.service");
const { revocarSesiones } = require("../middlewares/auth.middleware");
const {
  JWT_SECRET,
  JWT_ALGORITHM,
  JWT_EXPIRES_IN,
} = require("../config/env");

function httpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

// Con la contraseña actual adentro de la clave: al cambiarla, el enlace deja de servir.
// Y como no es la clave de las sesiones, el enlace tampoco sirve para entrar.
const claveRestablecer = (hash) => `${JWT_SECRET}:restablecer:${hash}`;

class AuthService {
  // No espera el envío ni dice si el correo existe: la respuesta es siempre la misma.
  pedirRestablecer(email) {
    const frontend = String(process.env.FRONTEND_URL || "").trim().replace(/\/$/, "");
    if (!correo.disponible() || !frontend) {
      throw httpError("Todavía no podemos mandar correos. Pedile al administrador del taller que te cambie la contraseña desde Usuarios.", 503);
    }
    this._enviarEnlace(email, frontend).catch((e) => console.error("[restablecer]", e.message));
  }

  async _enviarEnlace(email, frontend) {
    const u = await userRepository.findByEmail(email);
    if (!u) return;
    const token = jwt.sign({ userId: u.id }, claveRestablecer(u.password_hash), { algorithm: JWT_ALGORITHM, expiresIn: "30m" });
    await correo.enviar({
      para: u.email,
      asunto: "Cambiar tu contraseña de GestoCar",
      // El token va después del # para que no quede en los registros de ningún servidor
      texto: `Hola ${u.nombre}:\n\nPara elegir una contraseña nueva, entrá acá (vale 30 minutos y una sola vez):\n${frontend}/restablecer#${token}\n\nSi no lo pediste, no hagas nada: tu contraseña sigue igual.`,
    });
  }

  async restablecer({ token, password }, ip) {
    const invalido = httpError("El enlace venció o ya se usó. Pedí uno nuevo.", 400);
    const userId = jwt.decode(token)?.userId;
    if (!Number.isInteger(userId)) throw invalido;
    const [[u]] = await pool.query(
      "SELECT id, taller_id, nombre, rol, password_hash FROM usuarios WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [userId],
    );
    if (!u) throw invalido;
    try {
      jwt.verify(token, claveRestablecer(u.password_hash), { algorithms: [JWT_ALGORITHM] });
    } catch {
      throw invalido;
    }
    // Con la contraseña anterior en el WHERE: dos usos a la vez del mismo enlace no pasan los dos
    const [r] = await pool.query("UPDATE usuarios SET password_hash = ? WHERE id = ? AND password_hash = ?", [
      await bcrypt.hash(password, 10),
      u.id,
      u.password_hash,
    ]);
    if (!r.affectedRows) throw invalido;
    revocarSesiones(u.id);
    auditService.registrar({
      tallerId: u.taller_id,
      usuario: { userId: u.id, nombre: u.nombre, rol: u.rol },
      accion: "RESTABLECER_CONTRASENA",
      entidad: "usuario",
      entidadId: u.id,
      ip,
    });
  }

  async login(email, password) {
    const user = await userRepository.findByEmail(email);

    if (!user) {
      const error = new Error("Credenciales inválidas");
      error.statusCode = 401;
      throw error;
    }

    if (!user.taller_activo) {
      const error = new Error("El taller asociado se encuentra suspendido");
      error.statusCode = 403;
      throw error;
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      const error = new Error("Credenciales inválidas");
      error.statusCode = 401;
      throw error;
    }

    // El payload incluye taller_id para las consultas multitenant
    const payload = {
      userId: user.id,
      tallerId: user.taller_id,
      nombre: user.nombre,
      email: user.email,
      rol: user.rol,
    };

    const token = jwt.sign(payload, JWT_SECRET, {
      algorithm: JWT_ALGORITHM,
      expiresIn: JWT_EXPIRES_IN,
    });

    return {
      token,
      user: {
        id: user.id,
        taller_id: user.taller_id,
        nombre: user.nombre,
        email: user.email,
        rol: user.rol,
        taller_nombre: user.taller_nombre,
      },
    };
  }

  // Solo lo invocan usuarios autenticados con rol ADMIN o SUPERADMIN (ver auth.routes).
  // - ADMIN: crea usuarios únicamente dentro de su propio taller; el taller sale del token.
  // - SUPERADMIN: puede indicar taller_id en el body, o usa el taller con el que está operando.
  async register(data, actor) {
    const esSuperAdmin = actor.rol === "SUPERADMIN";

    let tallerId = actor.tallerId;
    if (data.taller_id !== undefined) {
      if (!esSuperAdmin && data.taller_id !== actor.tallerId) {
        throw httpError(
          "No tenés permiso para crear usuarios en otro taller",
          403,
        );
      }
      tallerId = data.taller_id;
    }

    const [[taller]] = await pool.query(
      "SELECT id FROM talleres WHERE id = ? AND deleted_at IS NULL LIMIT 1",
      [tallerId],
    );
    if (!taller) {
      throw httpError("Taller no encontrado", 404);
    }

    const existing = await userRepository.findByEmail(data.email);
    if (existing) {
      throw httpError(`El email ${data.email} ya está registrado`, 409);
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(data.password, salt);

    const insertId = await userRepository.create({
      taller_id: tallerId,
      nombre: data.nombre,
      email: data.email,
      password_hash,
      rol: data.rol,
    });

    return {
      id: insertId,
      taller_id: tallerId,
      nombre: data.nombre,
      email: data.email,
      rol: data.rol,
    };
  }
}

module.exports = new AuthService();
