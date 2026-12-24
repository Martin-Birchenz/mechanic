const mpTaller = require("../services/mp-taller.service");

const urlPublica = (req) => (process.env.PUBLIC_API_URL || `${req.get("x-forwarded-proto") || req.protocol}://${req.get("host")}`).replace(/\/$/, "");
const responder = (fn) => async (req, res, next) => {
  try { res.json({ status: "success", data: await fn(req) }); } catch (e) { next(e); }
};
const ordenId = (req) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw Object.assign(new Error("Orden inválida."), { statusCode: 400 });
  return id;
};

const estado = responder(async (req) => ({ disponible: mpTaller.disponible(), conectado: await mpTaller.conectado(req.tallerId) }));
const conectar = responder(async (req) => ({ url: mpTaller.urlConexion(req.tallerId, urlPublica(req)) }));
const desconectar = responder(async (req) => { await mpTaller.desconectar(req.tallerId); return { conectado: false }; });
const estadoOrden = responder((req) => mpTaller.estadoOrden(req.tallerId, ordenId(req)));
const crearLink = responder((req) => mpTaller.crearLink(req.tallerId, ordenId(req), urlPublica(req)));

// Vuelta desde Mercado Pago después de que el taller autoriza (pública: el "state" firmado dice qué taller es).
async function volver(req, res) {
  let resultado = "ok";
  try {
    if (!req.query.code) throw new Error(String(req.query.error || "sin autorización"));
    await mpTaller.completarConexion({ code: req.query.code, state: req.query.state, base: urlPublica(req) });
  } catch (e) {
    console.error("[MP] No se pudo conectar la cuenta del taller:", e.message);
    resultado = "error";
  }
  res.redirect(`${mpTaller.urlFront()}/admin/mi-taller?mp=${resultado}#mercadopago`);
}

module.exports = { estado, conectar, desconectar, estadoOrden, crearLink, volver };
