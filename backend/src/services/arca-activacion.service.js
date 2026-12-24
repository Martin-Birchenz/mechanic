// Reglas para que cada taller active su facturación solo, sin poder facturar con un CUIT ajeno.
// GestoCar factura con un único certificado: cualquier CUIT que le haya delegado el servicio
// (o el del dueño del certificado) funcionaría, por eso hay que controlar de quién es.
const pool = require("../config/db");
const { CUIT_GESTOCAR } = require("../config/tramites");
const { discriminaIva } = require("../utils/iva");
const { ARCA_SIMULAR } = require("../config/env");
const arcaWs = require("./arca.ws");

const digitos = (v) => String(v || "").replace(/\D/g, "");
const error = (statusCode, message) => Object.assign(new Error(message), { statusCode });

async function validarCuitPropio(tallerId, cuit) {
  const c = digitos(cuit);
  if (c === digitos(CUIT_GESTOCAR())) throw error(409, "Ese es el CUIT de GestoCar. Poné el CUIT de tu taller.");
  const [otros] = await pool.query(
    "SELECT id FROM talleres WHERE id <> ? AND REPLACE(REPLACE(cuit, '-', ''), ' ', '') = ? LIMIT 1",
    [tallerId, c],
  );
  if (otros.length) throw error(409, "Ese CUIT ya lo usa otro taller en GestoCar. Si es tuyo, escribinos y lo resolvemos.");
}

// Llamar ANTES de guardar un CUIT. Si cambia, el taller vuelve a pruebas hasta que lo active de nuevo.
// La consola central queda afuera: resuelve los casos especiales (por ejemplo, dos sucursales).
async function antesDeCambiarCuit(tallerId, cuitNuevo, rol) {
  if (rol === "SUPERADMIN" || !digitos(cuitNuevo)) return false;
  const [[actual]] = await pool.query("SELECT cuit FROM talleres WHERE id = ?", [tallerId]);
  if (digitos(actual?.cuit) === digitos(cuitNuevo)) return false;
  await validarCuitPropio(tallerId, cuitNuevo);
  await pool.query("UPDATE talleres SET arca_ambiente = 'HOMO' WHERE id = ?", [tallerId]);
  await pool
    .query("UPDATE taller_tramites SET estado = 'COMPLETO' WHERE taller_id = ? AND tipo = 'FACTURACION' AND estado = 'ACTIVO'", [tallerId])
    .catch((e) => { if (e?.code !== "ER_NO_SUCH_TABLE") throw e; });
  return true;
}

// Traduce el primer paso que falló a algo que el taller pueda resolver.
function explicar(pasos) {
  const i = pasos.findIndex((p) => !p.ok);
  const detalle = String(pasos[i].detalle || "");
  if (i < 3) return "No pudimos conectar con ARCA. No es un problema de tus datos: probá de nuevo en unos minutos y, si sigue, escribinos.";
  if (/\b600\b|relaciones|ValidacionDeToken|no autorizad/i.test(detalle)) {
    return "ARCA dice que todavía no autorizaste a GestoCar. Revisá el paso 3 (Nueva Relación > Facturación Electrónica). Si lo hiciste recién, puede tardar unos minutos.";
  }
  if (/\b11002\b|punto de venta|PtoVta/i.test(detalle)) {
    return "ARCA no reconoce ese punto de venta. Revisá el paso 2: el número tiene que ser el mismo y el sistema tiene que ser de tipo Web Services.";
  }
  return `ARCA respondió: ${detalle}`;
}

// Prueba la conexión real (solo consulta, no emite nada) y, si todo anda, pasa el taller a producción.
async function activar(tallerId, rol) {
  if (ARCA_SIMULAR) throw error(409, "GestoCar está en modo de prueba: no se puede activar la facturación real.");
  const [[tramite]] = await pool.query("SELECT estado FROM taller_tramites WHERE taller_id = ? AND tipo = ?", [tallerId, "FACTURACION"]);
  if (!tramite || tramite.estado === "PENDIENTE") throw error(400, "Primero completá y guardá todos los datos obligatorios.");
  const [[t]] = await pool.query("SELECT id, nombre, cuit, condicion_iva, pto_vta, arca_ambiente FROM talleres WHERE id = ?", [tallerId]);
  if (!t) throw error(404, "Taller no encontrado.");
  const cuit = digitos(t.cuit);
  if (rol !== "SUPERADMIN") await validarCuitPropio(tallerId, cuit);

  const pasos = await arcaWs.diagnosticar({ ambiente: "PROD", cuit, ptoVta: t.pto_vta, cbteTipo: discriminaIva(t.condicion_iva) ? 6 : 11 });
  if (!pasos.every((p) => p.ok)) {
    console.warn(`[arca] taller ${tallerId} no se pudo activar:`, pasos.find((p) => !p.ok)?.detalle);
    return { ok: false, mensaje: explicar(pasos) };
  }
  // Con el CUIT en el WHERE: si lo cambiaron mientras se probaba, no se activa uno sin probar.
  const [r] = await pool.query("UPDATE talleres SET arca_ambiente = 'PROD' WHERE id = ? AND cuit = ? AND pto_vta = ?", [tallerId, t.cuit, t.pto_vta]);
  if (!r.affectedRows) throw error(409, "Los datos cambiaron mientras probábamos. Intentá de nuevo.");
  // Los comprobantes viejos sin fecha de emisión son de cuando solo había pruebas: que no traben la orden.
  await pool
    .query("UPDATE comprobantes_arca SET estado = 'PRUEBA' WHERE taller_id = ? AND estado = 'APROBADO' AND fecha_emision IS NULL", [tallerId])
    .catch((e) => console.error("[arca] no se marcaron los comprobantes de prueba:", e.message));
  await pool.query("UPDATE taller_tramites SET estado = 'ACTIVO' WHERE taller_id = ? AND tipo = 'FACTURACION'", [tallerId]);
  return { ok: true, mensaje: "¡Listo! Ya podés emitir facturas reales desde GestoCar." };
}

module.exports = { antesDeCambiarCuit, activar, explicar };
