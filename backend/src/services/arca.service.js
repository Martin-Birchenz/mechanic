const crypto = require("crypto");
const { desglosarIva, discriminaIva } = require("../utils/iva");
const pool = require("../config/db");
const { ARCA_SIMULAR } = require("../config/env");
const arcaWs = require("./arca.ws");

// Un CAE real de ARCA son 14 dígitos numéricos. Todo lo que no cumpla eso (los CAE
// inventados por la simulación) se considera de prueba, sin validez fiscal.
const CAE_REAL = /^\d{14}$/;
const esCaeSimulado = (cae) => !CAE_REAL.test(String(cae || ""));

function httpError(message, statusCode) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

const formatoNumero = (ptoVta, cbteNro) =>
  `${String(ptoVta || 1).padStart(4, "0")}-${String(cbteNro || 0).padStart(8, "0")}`;

function mapearComprobante(row) {
  if (!row) return null;
  return {
    id: row.id,
    pto_vta: row.pto_vta,
    cbte_tipo: row.cbte_tipo,
    cbte_nro: row.cbte_nro,
    numero: formatoNumero(row.pto_vta, row.cbte_nro),
    importe_total: Number(row.importe_total),
    cae: row.cae,
    cae_vto: row.cae_vto,
    estado: row.estado,
    simulado: esCaeSimulado(row.cae),
  };
}

// Arma las líneas que se guardan con la factura (para su PDF). Si no suman el total facturado
// (por ejemplo, se cambió el importe a mano), se deja una sola línea con el total: la factura
// nunca muestra renglones que no coincidan con el importe autorizado por ARCA.
function normalizarDetalle(detalle, total, descripcionGeneral) {
  const lineas = (Array.isArray(detalle) ? detalle : [])
    .map((l) => ({
      codigo: String(l.codigo || "").slice(0, 30),
      descripcion: String(l.descripcion || "").trim().slice(0, 150),
      cantidad: Number(l.cantidad) > 0 ? Number(l.cantidad) : 1,
      subtotal: Number(Number(l.subtotal ?? 0).toFixed(2)),
    }))
    .filter((l) => l.descripcion && l.subtotal > 0);
  const suma = lineas.reduce((a, l) => a + l.subtotal, 0);
  if (!lineas.length || Math.abs(suma - Number(total)) > 0.011) {
    return [{ codigo: "", descripcion: descripcionGeneral || "Servicios y repuestos", cantidad: 1, subtotal: Number(Number(total).toFixed(2)) }];
  }
  return lineas;
}

class ArcaService {
  async obtenerConfigTaller(tallerId) {
    const [[taller]] = await pool.query(
      `SELECT id, nombre, cuit, condicion_iva, pto_vta, arca_ambiente, arca_cert_pem, arca_key_pem
       FROM talleres
       WHERE id = ?
       LIMIT 1`,
      [tallerId],
    );

    if (!taller) {
      const err = new Error("Taller no encontrado");
      err.statusCode = 404;
      throw err;
    }

    return taller;
  }

  async obtenerSiguienteNumero(tallerId, ptoVta, cbteTipo) {
    const [[row]] = await pool.query(
      `SELECT COALESCE(MAX(cbte_nro), 0) AS ultimo_nro
       FROM comprobantes_arca
       WHERE taller_id = ? AND pto_vta = ? AND cbte_tipo = ?`,
      [tallerId, ptoVta, cbteTipo],
    );

    return Number(row?.ultimo_nro || 0) + 1;
  }

  // Último comprobante aprobado de una orden o de una venta de mostrador (o null).
  async _buscarComprobante(tallerId, campo, id) {
    // `campo` es siempre uno de estos dos valores fijos, nunca texto del usuario.
    if (campo !== "orden_id" && campo !== "venta_mostrador_id") {
      throw new Error("Campo de comprobante inválido");
    }
    const [[row]] = await pool.query(
      `SELECT id, cbte_tipo, pto_vta, cbte_nro, importe_total, cae, cae_vto, estado
       FROM comprobantes_arca
       WHERE taller_id = ? AND ${campo} = ? AND estado = 'APROBADO'
       ORDER BY id DESC
       LIMIT 1`,
      [tallerId, id],
    );
    return mapearComprobante(row);
  }

  // Mismo formato de comprobante que usan las órdenes (para mostrarlo junto a cada venta).
  formatearComprobante(row) {
    return mapearComprobante(row);
  }

  async obtenerComprobanteDeOrden(tallerId, ordenId) {
    return this._buscarComprobante(tallerId, "orden_id", ordenId);
  }

  // Guarda el comprobante. Si la base todavía no tiene las columnas del PDF (script
  // agregar-datos-factura-pdf.sql), guarda igual lo esencial: nunca se pierde una factura.
  async _guardarComprobante(base, extra) {
    const colsBase = ["taller_id", "orden_id", "venta_mostrador_id", "cbte_tipo", "pto_vta", "cbte_nro", "doc_tipo", "doc_nro", "importe_total", "importe_neto", "importe_iva", "cae", "cae_vto", "estado"];
    const run = (cols, vals) =>
      pool.query(`INSERT INTO comprobantes_arca (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`, vals);
    const vBase = colsBase.map((c) => base[c]);
    const colsExtra = ["fecha_emision", "receptor_nombre", "receptor_domicilio", "receptor_cond_iva", "detalle"];
    try {
      const [r] = await run([...colsBase, ...colsExtra], [...vBase, ...colsExtra.map((c) => (c === "detalle" ? JSON.stringify(extra.detalle) : extra[c] ?? null))]);
      return r;
    } catch (e) {
      if (e?.code !== "ER_BAD_FIELD_ERROR") throw e;
      const [r] = await run(colsBase, vBase);
      return r;
    }
  }

  // Emisión real contra ARCA con el certificado de GestoCar y la delegación del taller.
  async _emitirReal(tallerId, taller, ambiente, payload) {
    const nombreAmb = arcaWs.ambienteNorm(ambiente) === "PROD" ? "producción" : "pruebas";
    if (!arcaWs.credenciales(ambiente)) {
      throw httpError(
        `El servidor todavía no tiene cargado el certificado de ARCA de ${nombreAmb}, por eso no se puede emitir un comprobante fiscal.`,
        409,
      );
    }
    const cuit = String(taller.cuit || "").replace(/\D/g, "");
    const ptoVta = Number(payload.pto_vta || taller.pto_vta || 0);
    if (cuit.length !== 11 || !ptoVta) {
      throw httpError(
        "Para facturar hace falta completar el CUIT y el punto de venta del taller (Mi Taller > Trámites y conexiones).",
        409,
      );
    }
    const discrimina = discriminaIva(taller.condicion_iva);
    const cbteTipo = Number(payload.cbte_tipo || (discrimina ? 6 : 11));
    const docTipo = Number(payload.doc_tipo || 99);
    const docNro = String(payload.doc_nro || "0").replace(/\D/g, "") || "0";
    const importeTotal = Number(payload.importe_total || 0);
    if (!(importeTotal > 0)) throw httpError("El importe total debe ser mayor a 0", 400);
    if (docTipo !== 99 && docNro === "0") throw httpError("Falta el número de documento del cliente.", 400);

    const factura = discrimina && [1, 6].includes(cbteTipo);
    const base = factura ? desglosarIva(importeTotal) : { neto: importeTotal, iva: 0 };
    const importeNeto = payload.importe_neto !== undefined ? Number(payload.importe_neto) : base.neto;
    const importeIva = payload.importe_iva !== undefined ? Number(payload.importe_iva) : base.iva;
    if (Math.abs(importeNeto + importeIva - importeTotal) > 0.011) {
      throw httpError("El neto más el IVA no coincide con el total.", 400);
    }

    const existente = payload.orden_id
      ? await this._buscarComprobante(tallerId, "orden_id", payload.orden_id)
      : payload.venta_mostrador_id
        ? await this._buscarComprobante(tallerId, "venta_mostrador_id", payload.venta_mostrador_id)
        : null;
    if (existente) {
      throw httpError(
        `${payload.orden_id ? "Esta orden" : "Esta venta"} ya tiene emitido el comprobante ${existente.numero}.`,
        409,
      );
    }

    // El número lo manda ARCA (es la fuente de verdad), no nuestra base.
    const ultimo = await arcaWs.ultimoAutorizado({ ambiente, cuit, ptoVta, cbteTipo });
    const cbteNro = ultimo + 1;
    const hoy = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); // fecha argentina
    const condIvaReceptor =
      Number(payload.condicion_iva_receptor_id) ||
      (docTipo === 99 ? 5 : cbteTipo === 1 ? 1 : 5);

    const r = await arcaWs.solicitarCAE({
      ambiente, cuit, ptoVta, cbteTipo, docTipo, docNro, cbteNro, fecha: hoy,
      total: importeTotal, neto: importeNeto, iva: importeIva, condIvaReceptor,
    });
    if (!r.aprobado) {
      const motivo = [...r.errores, ...r.observaciones].join(" | ") || "ARCA no aprobó el comprobante.";
      throw httpError(`ARCA rechazó el comprobante: ${motivo}`, 422);
    }
    const caeVto = String(r.caeVto || "");
    const result = await this._guardarComprobante(
      { taller_id: tallerId, orden_id: payload.orden_id || null, venta_mostrador_id: payload.venta_mostrador_id || null, cbte_tipo: cbteTipo, pto_vta: ptoVta, cbte_nro: cbteNro, doc_tipo: docTipo, doc_nro: docNro, importe_total: importeTotal, importe_neto: importeNeto, importe_iva: importeIva, cae: r.cae, cae_vto: caeVto, estado: "APROBADO" },
      {
        fecha_emision: hoy,
        receptor_nombre: docTipo === 99 ? null : String(payload.receptor_nombre || "").trim().slice(0, 150) || null,
        receptor_domicilio: String(payload.receptor_domicilio || "").trim().slice(0, 200) || null,
        receptor_cond_iva: condIvaReceptor,
        detalle: normalizarDetalle(payload.detalle, importeTotal, payload.descripcion_general),
      },
    );
    return {
      id: result.insertId, taller_id: tallerId, ambiente, simulado: false,
      pto_vta: ptoVta, cbte_tipo: cbteTipo, cbte_nro: cbteNro, numero: formatoNumero(ptoVta, cbteNro),
      importe_total: importeTotal, importe_neto: importeNeto, importe_iva: importeIva,
      cae: r.cae, cae_vto: caeVto, estado: "APROBADO", observaciones: r.observaciones,
    };
  }

  async emitirComprobante(tallerId, payload = {}) {
    const taller = await this.obtenerConfigTaller(tallerId);

    const ambiente = String(taller.arca_ambiente || "HOMO").toUpperCase();

    // --- Quién puede emitir y cómo ---
    // Nunca se inventa un comprobante por falta de certificado: sin el modo de prueba
    // explícito (ARCA_SIMULAR=true), solo se emite de verdad contra ARCA.
    if (!ARCA_SIMULAR) {
      return this._emitirReal(tallerId, taller, ambiente, payload);
    }
    if (ambiente === "PROD") {
      throw httpError(
        "La emisión de prueba está deshabilitada para talleres configurados en producción de ARCA.",
        409,
      );
    }

    // --- Datos del comprobante ---
    const ptoVta = Number(payload.pto_vta || taller.pto_vta || 1);
    const cbteTipo = Number(payload.cbte_tipo || 11); // 11 = Factura C; 1 = Factura A; 6 = Factura B
    const docTipo = Number(payload.doc_tipo || 99); // 99 = Consumidor Final; 80 = CUIT; 96 = DNI
    const docNro = String(payload.doc_nro || "0").trim() || "0";

    const importeTotal = Number(payload.importe_total || 0);
    if (importeTotal <= 0) {
      throw httpError("El importe total debe ser mayor a 0", 400);
    }

    // Responsable Inscripto con Factura A (1) o B (6): el IVA 21% va discriminado y está incluido
    // en el total. En cualquier otro caso (por ejemplo Factura C) el neto es el total y no hay IVA.
    const discrimina = discriminaIva(taller.condicion_iva) && [1, 6].includes(cbteTipo);
    const porDefecto = discrimina
      ? desglosarIva(importeTotal)
      : { neto: importeTotal, iva: 0 };
    const importeNeto =
      payload.importe_neto !== undefined
        ? Number(payload.importe_neto)
        : porDefecto.neto;
    const importeIva =
      payload.importe_iva !== undefined
        ? Number(payload.importe_iva)
        : discrimina
          ? porDefecto.iva
          : Number((importeTotal - importeNeto).toFixed(2));

    // --- Una orden (o venta) no se factura dos veces ---
    const existente = payload.orden_id
      ? await this._buscarComprobante(tallerId, "orden_id", payload.orden_id)
      : payload.venta_mostrador_id
        ? await this._buscarComprobante(
            tallerId,
            "venta_mostrador_id",
            payload.venta_mostrador_id,
          )
        : null;
    if (existente) {
      throw httpError(
        `${payload.orden_id ? "Esta orden" : "Esta venta"} ya tiene emitido el comprobante ${existente.numero}.`,
        409,
      );
    }

    const cbteNro = await this.obtenerSiguienteNumero(
      tallerId,
      ptoVta,
      cbteTipo,
    );

    // CAE de prueba: empieza con "SIM" y tiene letras, así no se puede confundir con uno real
    // (los reales son 14 dígitos numéricos).
    const cae = `SIM${crypto.randomBytes(6).toString("hex").toUpperCase().slice(0, 11)}`;
    const vtoDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    const caeVto = vtoDate.toISOString().slice(0, 10).replace(/-/g, "");
    const estado = "APROBADO";

    const result = await this._guardarComprobante(
      { taller_id: tallerId, orden_id: payload.orden_id || null, venta_mostrador_id: payload.venta_mostrador_id || null, cbte_tipo: cbteTipo, pto_vta: ptoVta, cbte_nro: cbteNro, doc_tipo: docTipo, doc_nro: docNro, importe_total: importeTotal, importe_neto: importeNeto, importe_iva: importeIva, cae, cae_vto: caeVto, estado },
      {
        fecha_emision: new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10),
        receptor_nombre: docTipo === 99 ? null : String(payload.receptor_nombre || "").trim().slice(0, 150) || null,
        receptor_domicilio: String(payload.receptor_domicilio || "").trim().slice(0, 200) || null,
        receptor_cond_iva: docTipo === 99 ? 5 : cbteTipo === 1 ? 1 : 5,
        detalle: normalizarDetalle(payload.detalle, importeTotal, payload.descripcion_general),
      },
    );

    return {
      id: result.insertId,
      taller_id: tallerId,
      ambiente,
      simulado: true,
      pto_vta: ptoVta,
      cbte_tipo: cbteTipo,
      cbte_nro: cbteNro,
      numero: formatoNumero(ptoVta, cbteNro),
      importe_total: importeTotal,
      importe_neto: importeNeto,
      importe_iva: importeIva,
      cae,
      cae_vto: caeVto,
      estado,
    };
  }
}

module.exports = new ArcaService();
