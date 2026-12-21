// Verificación anti-robots de Cloudflare Turnstile para la consulta pública por patente.
// Si no está configurada VITE_TURNSTILE_SITE_KEY, no hace nada y la página anda como siempre.
const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY;
let cargando = null;

function cargarScript() {
  if (window.turnstile) return Promise.resolve();
  if (!cargando) {
    cargando = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = resolve;
      s.onerror = () => { cargando = null; reject(new Error("No se pudo cargar la verificación.")); };
      document.head.appendChild(s);
    });
  }
  return cargando;
}

// Devuelve un token de un solo uso (o null si no está configurado).
export async function obtenerTokenTurnstile() {
  if (!SITE_KEY) return null;
  await cargarScript();
  return new Promise((resolve, reject) => {
    const caja = document.createElement("div");
    caja.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:99999";
    document.body.appendChild(caja);
    const limpiar = (id) => { try { window.turnstile.remove(id); } catch { /* ya no existe */ } caja.remove(); };
    let id;
    const timer = setTimeout(() => { limpiar(id); reject(new Error("La verificación tardó demasiado. Probá de nuevo.")); }, 20000);
    id = window.turnstile.render(caja, {
      sitekey: SITE_KEY,
      appearance: "interaction-only", // invisible, salvo que Cloudflare pida una comprobación
      callback: (token) => { clearTimeout(timer); limpiar(id); resolve(token); },
      "error-callback": () => { clearTimeout(timer); limpiar(id); reject(new Error("No se pudo verificar. Probá de nuevo.")); },
    });
  });
}
