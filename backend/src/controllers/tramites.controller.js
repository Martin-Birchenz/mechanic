const pool = require("../config/db");
const { TRAMITES, ESTADOS, CUIT_GESTOCAR, procesar } = require("../config/tramites");
const arcaActivacion = require("../services/arca-activacion.service");

const err = (status, message, extra = {}) => Object.assign(new Error(message), { statusCode: status, ...extra });
const FALTA_TABLA = "Falta crear la tabla de trámites. Ejecutá backend/scripts/crear-tramites-taller.sql.";
const tablaFaltante = (e) => e?.code === "ER_NO_SUCH_TABLE" || /taller_tramites.*doesn't exist/i.test(e?.message || "");
const leerDatos = (d) => {
  if (!d) return {};
  if (typeof d === "string") { try { return JSON.parse(d); } catch { return {}; } }
  return d;
};
const tipoValido = (t) => Object.prototype.hasOwnProperty.call(TRAMITES, t);

function armar(tipo, fila) {
  const def = TRAMITES[tipo];
  return {
    tipo,
    titulo: def.titulo,
    ayuda: def.ayuda,
    campos: def.campos,
    pasos: (def.pasos || []).map((p) => ({
      ...p,
      detalle: p.detalle.map((l) => l.replace("{CUIT_GESTOCAR}", CUIT_GESTOCAR())),
    })),
    estado: fila?.estado || "PENDIENTE",
    datos: leerDatos(fila?.datos),
    nota_equipo: fila?.nota_equipo || null,
    actualizado: fila?.updated_at || null,
  };
}

// El admin del taller ve sus trámites (con sus campos, para armar el formulario).
async function listar(req, res, next) {
  try {
    let filas = [];
    try {
      [filas] = await pool.query(
        "SELECT tipo, estado, datos, nota_equipo, updated_at FROM taller_tramites WHERE taller_id = ?",
        [req.tallerId],
      );
    } catch (e) {
      if (!tablaFaltante(e)) throw e;
    }
    const data = Object.keys(TRAMITES).map((tipo) => armar(tipo, filas.find((f) => f.tipo === tipo)));
    res.json({ status: "success", data });
  } catch (e) {
    next(e);
  }
}

// Guarda los datos (se puede guardar de a partes). Si está todo lo requerido, pasa a COMPLETO.
async function guardar(req, res, next) {
  try {
    const tipo = String(req.params.tipo || "").toUpperCase();
    if (!tipoValido(tipo)) throw err(404, "Ese trámite no existe.");
    const { datos, errores, completo } = procesar(tipo, req.body?.datos || {});
    if (Object.keys(errores).length) throw err(400, "Revisá los datos marcados.", { errores });

    let previo;
    try {
      [[previo]] = await pool.query(
        "SELECT estado FROM taller_tramites WHERE taller_id = ? AND tipo = ?",
        [req.tallerId, tipo],
      );
    } catch (e) {
      if (tablaFaltante(e)) throw err(503, FALTA_TABLA);
      throw e;
    }
    // Lo que ya está confirmado se copia a la ficha del taller, para que todo el sistema use el mismo dato.
    const sync = completo && TRAMITES[tipo].sincronizar ? TRAMITES[tipo].sincronizar(datos) : null;
    const cambioCuit = sync ? await arcaActivacion.antesDeCambiarCuit(req.tallerId, sync.cuit, req.user?.rol) : false;
    const avanzado = !cambioCuit && previo && ["EN_PROCESO", "ACTIVO"].includes(previo.estado);
    const estado = !completo ? "PENDIENTE" : avanzado ? previo.estado : "COMPLETO";

    await pool.query(
      `INSERT INTO taller_tramites (taller_id, tipo, estado, datos) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE estado = VALUES(estado), datos = VALUES(datos)`,
      [req.tallerId, tipo, estado, JSON.stringify(datos)],
    );

    if (sync) {
      await pool.query(
        "UPDATE talleres SET cuit = ?, condicion_iva = ?, pto_vta = ? WHERE id = ?",
        [sync.cuit, sync.condicion_iva, sync.pto_vta, req.tallerId],
      );
    }
    res.json({ status: "success", data: { ...armar(tipo, { estado, datos }), completo } });
  } catch (e) {
    if (e.errores) return res.status(e.statusCode).json({ status: "error", message: e.message, errores: e.errores });
    next(e);
  }
}

// El taller prueba su conexión con ARCA y, si anda, empieza a emitir facturas reales.
async function activarFacturacion(req, res, next) {
  try {
    if (req.body?.confirmo !== true) throw err(400, "Confirmá que las facturas van a ser reales.");
    res.json({ status: "success", data: await arcaActivacion.activar(req.tallerId, req.user?.rol) });
  } catch (e) {
    next(e);
  }
}

// Consola central: estado de los trámites de todos los talleres (sin tocar certificados ni claves).
async function listarTodos(req, res, next) {
  try {
    const [talleres] = await pool.query("SELECT id, nombre, slug FROM talleres ORDER BY nombre");
    let filas = [];
    try {
      [filas] = await pool.query("SELECT taller_id, tipo, estado, datos, nota_equipo, updated_at FROM taller_tramites");
    } catch (e) {
      if (!tablaFaltante(e)) throw e;
    }
    const data = talleres.map((t) => ({
      taller_id: t.id,
      nombre: t.nombre,
      slug: t.slug,
      tramites: Object.keys(TRAMITES).map((tipo) =>
        armar(tipo, filas.find((f) => f.taller_id === t.id && f.tipo === tipo)),
      ),
    }));
    res.json({ status: "success", data });
  } catch (e) {
    next(e);
  }
}

// Consola central: avanzar el estado (EN_PROCESO, ACTIVO) y dejar una nota para el cliente.
async function cambiarEstado(req, res, next) {
  try {
    const tallerId = Number(req.params.tallerId);
    const tipo = String(req.params.tipo || "").toUpperCase();
    if (!Number.isInteger(tallerId) || tallerId <= 0) throw err(400, "Taller inválido.");
    if (!tipoValido(tipo)) throw err(404, "Ese trámite no existe.");
    const estado = String(req.body?.estado || "").toUpperCase();
    if (!ESTADOS.includes(estado)) throw err(400, "Estado inválido.");
    const nota = req.body?.nota === undefined ? undefined : String(req.body.nota || "").trim().slice(0, 500) || null;

    let fila;
    try {
      [[fila]] = await pool.query(
        "SELECT estado FROM taller_tramites WHERE taller_id = ? AND tipo = ?",
        [tallerId, tipo],
      );
    } catch (e) {
      if (tablaFaltante(e)) throw err(503, FALTA_TABLA);
      throw e;
    }
    if (!fila) throw err(404, "El taller todavía no empezó este trámite.");
    if (fila.estado === "PENDIENTE" && estado !== "PENDIENTE") {
      throw err(400, "El taller todavía no completó todos los datos de este trámite.");
    }
    await pool.query(
      "UPDATE taller_tramites SET estado = ?, nota_equipo = COALESCE(?, nota_equipo) WHERE taller_id = ? AND tipo = ?",
      [estado, nota === undefined ? null : nota, tallerId, tipo],
    );
    res.json({ status: "success", data: { taller_id: tallerId, tipo, estado } });
  } catch (e) {
    next(e);
  }
}

// Consola central: prueba la conexión con ARCA de un taller, paso a paso, SIN emitir nada.
async function probarArca(req, res, next) {
  try {
    const tallerId = Number(req.body?.taller_id);
    if (!Number.isInteger(tallerId) || tallerId <= 0) throw err(400, "Taller inválido.");
    const [[t]] = await pool.query(
      "SELECT id, nombre, cuit, condicion_iva, pto_vta, arca_ambiente FROM talleres WHERE id = ?",
      [tallerId],
    );
    if (!t) throw err(404, "Taller no encontrado.");
    const arcaWs = require("../services/arca.ws");
    const { discriminaIva } = require("../utils/iva");
    const pasos = await arcaWs.diagnosticar({
      ambiente: t.arca_ambiente,
      cuit: String(t.cuit || "").replace(/\D/g, ""),
      ptoVta: t.pto_vta,
      cbteTipo: discriminaIva(t.condicion_iva) ? 6 : 11,
    });
    res.json({
      status: "success",
      data: { taller: t.nombre, ambiente: arcaWs.ambienteNorm(t.arca_ambiente), ok: pasos.every((p) => p.ok), pasos },
    });
  } catch (e) {
    next(e);
  }
}

module.exports = { probarArca, activarFacturacion, listar, guardar, listarTodos, cambiarEstado };
