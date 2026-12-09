const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const pool = require("../config/db");
const userRepository = require("../repositories/user.repository");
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

class AuthService {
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
