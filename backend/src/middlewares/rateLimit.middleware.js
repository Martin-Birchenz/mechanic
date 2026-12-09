const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

const respuesta429 = (message) => ({ status: "error", message });

const comunes = {
  standardHeaders: "draft-7",
  legacyHeaders: false,
};

// Límite general de toda la API por IP. Es un piso contra abuso, no una cuota de uso:
// un taller con varios usuarios en la misma red no debería acercarse a este valor.
const apiLimiter = rateLimit({
  ...comunes,
  windowMs: 60 * 1000,
  limit: 300,
  message: respuesta429(
    "Demasiadas solicitudes. Esperá un momento e intentá de nuevo.",
  ),
});

// Portal público (sin login): estado y historial por patente. Más estricto para dificultar
// que alguien recorra patentes de a miles.
const publicLimiter = rateLimit({
  ...comunes,
  windowMs: 60 * 1000,
  limit: 40,
  message: respuesta429(
    "Demasiadas consultas seguidas. Esperá un minuto e intentá de nuevo.",
  ),
});

// Login: solo cuentan los intentos fallidos (skipSuccessfulRequests), así un usuario que
// entra bien nunca se bloquea a sí mismo.

// Por IP: frena a quien prueba muchas cuentas desde un mismo lugar.
const loginIpLimiter = rateLimit({
  ...comunes,
  windowMs: 15 * 60 * 1000,
  limit: 30,
  skipSuccessfulRequests: true,
  message: respuesta429(
    "Demasiados intentos de inicio de sesión. Probá de nuevo en 15 minutos.",
  ),
});

// Por IP + email: bloqueo temporal de una cuenta tras 5 fallos desde el mismo lugar.
// Incluye la IP a propósito: así un tercero no puede dejar afuera al dueño de la cuenta
// repitiendo su email desde otro lado.
const loginFailureLimiter = rateLimit({
  ...comunes,
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const email = String(req.body?.email || "")
      .trim()
      .toLowerCase();
    return `${ipKeyGenerator(req.ip)}|${email}`;
  },
  message: respuesta429(
    "Demasiados intentos fallidos con esta cuenta. Probá de nuevo en 15 minutos.",
  ),
});

module.exports = {
  apiLimiter,
  publicLimiter,
  loginIpLimiter,
  loginFailureLimiter,
};
