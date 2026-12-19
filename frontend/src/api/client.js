const BASE_URL =
  import.meta.env.VITE_API_URL || "https://mechanic-o468.onrender.com/api";

const MENSAJE_SIN_SERVIDOR =
  "No se pudo conectar con el servidor. Puede estar despertando o reiniciando: esperá unos segundos y probá de nuevo.";

// Si el servidor no responde (por ejemplo, recién despertando), las lecturas se reintentan solas.
// Las escrituras no se repiten, para no duplicar un cobro o una orden.
async function pedir(url, opciones) {
  const esLectura = !opciones.method || String(opciones.method).toUpperCase() === "GET";
  const intentos = esLectura ? 3 : 1;
  for (let i = 1; ; i++) {
    try {
      return await fetch(url, opciones);
    } catch {
      if (i >= intentos) throw new Error(MENSAJE_SIN_SERVIDOR);
      await new Promise((r) => setTimeout(r, 2500 * i));
    }
  }
}

export async function apiFetch(endpoint, options = {}) {
  const token = localStorage.getItem("taller_token");
  const activeTallerId = localStorage.getItem("superadmin_taller_id");

  const isFormData =
    typeof FormData !== "undefined" && options.body instanceof FormData;

  const headers = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...options.headers,
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  // Permite al SuperAdmin operar dentro de cualquier taller cliente
  if (activeTallerId) {
    headers["x-taller-id"] = activeTallerId;
  }

  const response = await pedir(`${BASE_URL}${endpoint}`, { ...options, headers });

  const rawText = await response.text();
  let data;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    data = { message: rawText || `Error HTTP ${response.status}` };
  }

  if (!response.ok) {
    // Si el token venció o es inválido (y no estamos intentando loguearnos), limpiamos sesión
    if (response.status === 401 && !endpoint.includes("/auth/login")) {
      localStorage.removeItem("taller_token");
      localStorage.removeItem("taller_user");
      localStorage.removeItem("superadmin_taller_id");
      window.dispatchEvent(new Event("auth:unauthorized"));
    }

    const serverMessage =
      data?.message ||
      data?.error ||
      (Array.isArray(data?.errors)
        ? data.errors.map((e) => e.message || e).join(", ")
        : null) ||
      `Error ${response.status}: No se pudo completar la operación`;

    const error = new Error(serverMessage);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

// Baja un archivo protegido (por ejemplo el PDF de una factura) con la sesión del usuario.
export async function descargarArchivo(endpoint, nombreSugerido = "archivo.pdf") {
  const token = localStorage.getItem("taller_token");
  const activeTallerId = localStorage.getItem("superadmin_taller_id");
  const headers = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (activeTallerId) headers["x-taller-id"] = activeTallerId;
  const response = await fetch(`${BASE_URL}${endpoint}`, { headers });
  if (!response.ok) {
    let mensaje = `No se pudo descargar (error ${response.status}).`;
    try {
      const j = await response.json();
      if (j?.message) mensaje = j.message;
    } catch {
      /* respuesta sin cuerpo */
    }
    throw new Error(mensaje);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombreSugerido;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
