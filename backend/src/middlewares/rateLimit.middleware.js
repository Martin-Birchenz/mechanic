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

// "Olvidé mi contraseña": 3 correos por hora a la misma cuenta desde el mismo lugar.
const olvideLimiter = rateLimit({
  ...comunes,
  windowMs: 60 * 60 * 1000,
  limit: 3,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${String(req.body?.email || "").trim().toLowerCase()}`,
  message: respuesta429("Ya pediste varios enlaces. Revisá tu correo o probá de nuevo en una hora."),
});

const restablecerLimiter = rateLimit({
  ...comunes,
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: respuesta429("Demasiados intentos. Probá de nuevo en 15 minutos."),
});

// Detalle por patente + 4 dígitos. Hay solo 10.000 combinaciones posibles, así que el
// bloqueo es POR PATENTE (sin importar la IP): 5 fallos y esa patente queda bloqueada
// 15 minutos para este método. Rotar de IP no sirve para saltearlo.
// Contrapartida: alguien podría bloquear a propósito esta vía para una patente ajena;
// el cliente siempre puede usar el link de seguimiento que le manda el taller.
const detallePatenteLimiter = rateLimit({
  ...comunes,
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const slug = String(req.params?.slug || "").toLowerCase();
    const patente = String(req.params?.patente || "")
      .toUpperCase()
      .replace(/\s+/g, "");
    return `detalle|${slug}|${patente}`;
  },
  message: respuesta429(
    "Demasiados intentos con esta patente. Usá el link de seguimiento que te envió el taller o probá de nuevo en 15 minutos.",
  ),
});

// Además, por IP: frena a quien prueba muchas patentes distintas desde un mismo lugar.
const detalleIpLimiter = rateLimit({
  ...comunes,
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  message: respuesta429(
    "Demasiados intentos fallidos. Probá de nuevo en 15 minutos.",
  ),
});

// Links personales: solo cuentan los intentos con link inexistente (quien prueba tokens
// al azar). Un cliente real que abre su link no gasta cupo.
const linkIpLimiter = rateLimit({
  ...comunes,
  windowMs: 15 * 60 * 1000,
  limit: 30,
  skipSuccessfulRequests: true,
  message: respuesta429("Demasiados intentos con links inválidos. Probá de nuevo en 15 minutos."),
});

// Consulta pública del estado por patente. Cuentan SOLO las búsquedas sin resultado (quien
// recorre patentes al azar falla casi siempre; un cliente real acierta).
const avisarBloqueo = (tipo) => (req, res, _next, options) => {
  console.warn(`[seguridad] bloqueo ${tipo} ip=${req.ip} taller=${req.params?.slug}`);
  res.status(options.statusCode).json(options.message);
};

// Por IP: 12 patentes inexistentes cada 15 minutos.
const estadoIpLimiter = rateLimit({
  ...comunes,
  windowMs: 15 * 60 * 1000,
  limit: 12,
  skipSuccessfulRequests: true,
  handler: avisarBloqueo("estado-ip"),
  message: respuesta429("Demasiadas patentes no encontradas. Probá de nuevo en 15 minutos o pedile el link al taller."),
});

// Por taller (sin importar la IP): frena a quien rota de IP para seguir recorriendo patentes.
// Contrapartida: un tercero podría gastar este cupo a propósito; el cliente siempre puede usar el
// link de seguimiento que le manda el taller.
const estadoTallerLimiter = rateLimit({
  ...comunes,
  windowMs: 15 * 60 * 1000,
  limit: 150,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `estado|${String(req.params?.slug || "").toLowerCase()}`,
  handler: avisarBloqueo("estado-taller"),
  message: respuesta429("Hay muchas consultas sin resultado en este momento. Pedile al taller el link de seguimiento o probá más tarde."),
});

// Asistente del panel: cuesta plata por consulta, así que se limita por taller.
const asistenteLimiter = rateLimit({
  ...comunes,
  windowMs: 10 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => `asistente|${req.tallerId || ipKeyGenerator(req.ip)}`,
  message: respuesta429("Hiciste muchas preguntas seguidas. Esperá unos minutos y seguí."),
});

module.exports = {
  asistenteLimiter,
  estadoIpLimiter,
  estadoTallerLimiter,
  linkIpLimiter,
  detallePatenteLimiter,
  detalleIpLimiter,
  apiLimiter,
  publicLimiter,
  loginIpLimiter,
  loginFailureLimiter,
  olvideLimiter,
  restablecerLimiter,
};
