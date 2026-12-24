const jwt = require("jsonwebtoken");
const { JWT_SECRET, JWT_ALGORITHM } = require("../config/env");

// Usuario -> hasta qué momento (en segundos) no valen sus sesiones. Al cambiar la clave o el rol caen las
// anteriores y puede volver a entrar; al desactivarlo (`baja`) no vale ninguna.
// (Si el servidor se reinicia, la sesión vieja vence sola a las 12 h.)
const sesionesRevocadas = new Map();
const revocarSesiones = (userId, baja = false) =>
  sesionesRevocadas.set(Number(userId), baja ? Infinity : Math.floor(Date.now() / 1000));
const permitirSesiones = (userId) => sesionesRevocadas.delete(Number(userId));

const authenticate = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    const error = new Error("Token no proporcionado o formato inválido");
    error.statusCode = 401;
    return next(error);
  }

  const token = authHeader.split(" ")[1];

  try {
    const decoded = jwt.verify(token, JWT_SECRET, {
      algorithms: [JWT_ALGORITHM],
    });
    if (decoded.iat <= sesionesRevocadas.get(Number(decoded.userId))) throw new Error("sesión revocada");
    req.user = decoded;

    const overrideTallerId = req.headers["x-taller-id"];
    const parsedOverride =
      overrideTallerId !== undefined && overrideTallerId !== ""
        ? Number(overrideTallerId)
        : NaN;

    req.tallerId =
      decoded.rol === "SUPERADMIN" &&
      Number.isInteger(parsedOverride) &&
      parsedOverride > 0
        ? parsedOverride
        : decoded.tallerId;

    next();
  } catch (err) {
    const error = new Error("Token inválido o expirado");
    error.statusCode = 401;
    next(error);
  }
};

const authorizeRoles = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !req.user.rol) {
      const error = new Error("Usuario no autenticado");
      error.statusCode = 401;
      return next(error);
    }

    if (!allowedRoles.includes(req.user.rol)) {
      const error = new Error("Acceso denegado: permisos insuficientes");
      error.statusCode = 403;
      return next(error);
    }

    next();
  };
};

// Matriz de permisos:
//  - ADMIN / SUPERADMIN: todo lo del taller (caja, finanzas, compras, facturación, configuración).
//  - MECANICO: órdenes de trabajo, presupuestos, clientes y vehículos, stock (solo lectura),
//    recordatorios y calendario.
// Para darle a un rol acceso a otra ruta, cambiá solo el middleware en el archivo de rutas.
const requireAdmin = authorizeRoles("ADMIN", "SUPERADMIN");

module.exports = { authenticate, authorizeRoles, requireAdmin, revocarSesiones, permitirSesiones };
