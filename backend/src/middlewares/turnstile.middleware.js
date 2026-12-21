// Verificación anti-robots (Cloudflare Turnstile) para la consulta pública por patente.
// Solo se exige si está configurada TURNSTILE_SECRET_KEY: sin la variable, el sistema anda como antes.
// Si Cloudflare no responde, se deja pasar (los límites por IP y por taller siguen protegiendo).
const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

async function turnstile(req, res, next) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return next();

  const token = String(req.get("x-turnstile-token") || "").trim();
  if (!token || token.length > 2048) {
    const err = new Error("No pudimos verificar que sos una persona. Recargá la página e intentá de nuevo.");
    err.statusCode = 403;
    return next(err);
  }
  try {
    const body = new URLSearchParams({ secret, response: token, remoteip: req.ip || "" });
    const r = await fetch(VERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(4000) });
    const data = await r.json();
    if (data?.success === true) return next();
    const err = new Error("No pudimos verificar que sos una persona. Recargá la página e intentá de nuevo.");
    err.statusCode = 403;
    return next(err);
  } catch (e) {
    console.warn("[seguridad] Turnstile no respondió, se deja pasar:", e?.message);
    return next();
  }
}

module.exports = turnstile;
