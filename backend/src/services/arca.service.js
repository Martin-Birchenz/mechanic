const crypto = require("crypto");
const { desglosarIva, discriminaIva } = require("../utils/iva");
const pool = require("../config/db");
const { ARCA_SIMULAR } = require("../config/env");
const arcaWs = require("./arca.ws");

// Un CAE real de ARCA son 14 dígitos numéricos. Todo lo que no cumpla eso (los CAE
// inventados por la simulación) se considera de prueba, sin validez fiscal.
const CAE_REAL = /^\d{14}$/;
const esCaeSimulado = (cae) => !CAE_REAL.test(String(cae || ""));

// Nota de crédito que corresponde a cada factura: A, B y C.
const NOTA_DE = { 1: 3, 6: 8, 11: 13 };
const NOTAS = Object.values(NOTA_DE);

// Los comprobantes hechos en el ambiente de pruebas se guardan como PRUEBA: dejan de contar cuando
// el taller pasa a producción, así la orden se puede facturar de verdad.
const VIGENTE = `(estado = 'APROBADO' OR (estado = 'PRUEBA' AND NOT EXISTS (
  SELECT 1 FROM talleres tp WHERE tp.id = comprobantes_arca.taller_id AND tp.arca_ambiente = 'PROD')))`;

// Cada taller emite de a un comprobante: dos toques seguidos no facturan dos veces.
// shortcut: turno en memoria, alcanza con un solo servidor; con varios, usar GET_LOCK de MySQL.
const turnos = new Map();
async function enTurno(tallerId, fn) {
  const previo = turnos.get(tallerId) || Promise.resolve();
  const actual = previo.catch(() => {}).then(fn);
  turnos.set(tallerId, actual);
  try {
    return await actual;
  } finally {
    if (turnos.get(tallerId) === actual) turnos.delete(tallerId);
  }
}

// El comprobante que se le está pidiendo a ARCA, guardado ANTES de pedirlo. Si la respuesta no llega,
// la próxima emisión del taller le pregunta a ARCA qué pasó y lo recupera en vez de emitir otro.
let tablaLista = false;
async function asegurarIntentos() {
  if (tablaLista) return;
  await pool.query(`CREATE TABLE IF NOT EXISTS arca_intentos (
    taller_id INT PRIMARY KEY,
    emision JSON NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_arca_intento_taller FOREIGN KEY (taller_id) REFERENCES talleres (id) ON DELETE CASCADE
  ) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci`);
  tablaLista = true;
}
const cerrarIntento = (tallerId) => pool.query("DELETE FROM arca_intentos WHERE taller_id = ?", [tallerId]);

const hoyAR = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);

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

  // Factura vigente de una orden o de una venta de mostrador. null si no tiene o si la última la anuló
  // una nota de crédito.
  async _buscarComprobante(tallerId, campo, id) {
    // `campo` es siempre uno de estos dos valores fijos, nunca texto del usuario.
    if (campo !== "orden_id" && campo !== "venta_mostrador_id") {
      throw new Error("Campo de comprobante inválido");
    }
    const [[row]] = await pool.query(
      `SELECT id, cbte_tipo, pto_vta, cbte_nro, importe_total, cae, cae_vto, estado
       FROM comprobantes_arca
       WHERE taller_id = ? AND ${campo} = ? AND ${VIGENTE}
       ORDER BY id DESC
       LIMIT 1`,
      [tallerId, id],
    );
    return row && NOTAS.includes(Number(row.cbte_tipo)) ? null : mapearComprobante(row);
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

  // Si la emisión anterior quedó sin respuesta, averigua qué pasó. Devuelve el comprobante si estaba autorizado.
  async _recuperar(tallerId, ambiente) {
    await asegurarIntentos();
    const [[pendiente]] = await pool.query("SELECT emision FROM arca_intentos WHERE taller_id = ?", [tallerId]);
    if (!pendiente) return null;
    const { origen, cuit, ambiente: suyo, asociado, fila, extra } =
      typeof pendiente.emision === "string" ? JSON.parse(pendiente.emision) : pendiente.emision;
    // Uno de prueba no tiene que frenar las facturas reales
    if (suyo === "HOMO" && arcaWs.ambienteNorm(ambiente) === "PROD") {
      await cerrarIntento(tallerId);
      return null;
    }
    const c = await arcaWs.consultarComprobante({ ambiente: suyo, cuit, ptoVta: fila.pto_vta, cbteTipo: fila.cbte_tipo, cbteNro: fila.cbte_nro });
    // El número pudo haberlo usado otro sistema del taller: solo vale si es el mismo comprobante
    const esElMismo =
      c && c.fecha === extra.fecha_emision.replace(/-/g, "") && Math.abs(c.total - fila.importe_total) < 0.005 &&
      Number(c.docNro) === Number(fila.doc_nro) && (!asociado || c.asociados.some((a) => a.nro === Number(asociado.nro)));
    if (!esElMismo) {
      await cerrarIntento(tallerId);
      return null;
    }
    fila.cae = c.cae;
    fila.cae_vto = c.caeVto;
    // Pudo cortarse después de guardarlo y antes de cerrar el intento
    const [[ya]] = await pool.query("SELECT id FROM comprobantes_arca WHERE taller_id = ? AND cbte_nro = ? AND cae = ? LIMIT 1", [tallerId, fila.cbte_nro, c.cae]);
    const id = ya?.id ?? (await this._guardarComprobante(fila, extra)).insertId;
    await cerrarIntento(tallerId);
    return { origen, id, fila, observaciones: [] };
  }

  // Pide el CAE y guarda el comprobante. `fila` y `extra` son lo que va a la base, sin número ni CAE.
  async _autorizar(tallerId, { origen, ambiente, cuit, asociado = null }, fila, extra) {
    // El número lo manda ARCA (es la fuente de verdad), no nuestra base.
    fila.cbte_nro = 1 + (await arcaWs.ultimoAutorizado({ ambiente, cuit, ptoVta: fila.pto_vta, cbteTipo: fila.cbte_tipo }));
    const intento = { origen, cuit, ambiente: arcaWs.ambienteNorm(ambiente), asociado, fila, extra };
    await pool.query("REPLACE INTO arca_intentos (taller_id, emision) VALUES (?, ?)", [tallerId, JSON.stringify(intento)]);
    let r;
    try {
      r = await arcaWs.solicitarCAE({
        ambiente, cuit, ptoVta: fila.pto_vta, cbteTipo: fila.cbte_tipo, docTipo: fila.doc_tipo, docNro: fila.doc_nro,
        cbteNro: fila.cbte_nro, fecha: extra.fecha_emision, total: fila.importe_total, neto: fila.importe_neto, iva: fila.importe_iva,
        condIvaReceptor: extra.receptor_cond_iva, asociado,
      });
    } catch (err) {
      if (err.statusCode >= 500) err.message += " No sabemos si llegó a autorizarlo. Volvé a intentar en unos minutos: antes de emitir lo revisamos, así no sale dos veces.";
      throw err;
    }
    if (!r.aprobado) {
      // Sin motivo de rechazo no se sabe qué pasó: el intento queda para revisarlo
      const motivos = [...r.errores, ...r.observaciones];
      if (motivos.length) await cerrarIntento(tallerId);
      throw httpError(`ARCA rechazó el comprobante: ${motivos.join(" | ") || "no dio el motivo. Volvé a intentar en unos minutos."}`, 422);
    }
    fila.cae = r.cae;
    fila.cae_vto = String(r.caeVto || "");
    const { insertId: id } = await this._guardarComprobante(fila, extra);
    await cerrarIntento(tallerId);
    return { id, fila, observaciones: r.observaciones };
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

    const respuesta = ({ id, fila, observaciones }) => ({
      id, taller_id: tallerId, ambiente, simulado: false,
      pto_vta: fila.pto_vta, cbte_tipo: fila.cbte_tipo, cbte_nro: fila.cbte_nro, numero: formatoNumero(fila.pto_vta, fila.cbte_nro),
      importe_total: fila.importe_total, importe_neto: fila.importe_neto, importe_iva: fila.importe_iva,
      cae: fila.cae, cae_vto: fila.cae_vto, estado: "APROBADO", observaciones,
    });
    const origen = payload.orden_id ? `orden:${payload.orden_id}` : payload.venta_mostrador_id ? `venta:${payload.venta_mostrador_id}` : null;
    const previa = await this._recuperar(tallerId, ambiente);
    if (previa && origen && previa.origen === origen) return respuesta(previa);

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

    const condIvaReceptor =
      Number(payload.condicion_iva_receptor_id) ||
      (docTipo === 99 ? 5 : cbteTipo === 1 ? 1 : 5);
    return respuesta(await this._autorizar(
      tallerId,
      { origen, ambiente, cuit },
      { taller_id: tallerId, orden_id: payload.orden_id || null, venta_mostrador_id: payload.venta_mostrador_id || null, cbte_tipo: cbteTipo, pto_vta: ptoVta, doc_tipo: docTipo, doc_nro: docNro, importe_total: importeTotal, importe_neto: importeNeto, importe_iva: importeIva, estado: arcaWs.ambienteNorm(ambiente) === "PROD" ? "APROBADO" : "PRUEBA" },
      {
        fecha_emision: hoyAR(),
        receptor_nombre: docTipo === 99 ? null : String(payload.receptor_nombre || "").trim().slice(0, 150) || null,
        receptor_domicilio: String(payload.receptor_domicilio || "").trim().slice(0, 200) || null,
        receptor_cond_iva: condIvaReceptor,
        detalle: normalizarDetalle(payload.detalle, importeTotal, payload.descripcion_general),
      },
    ));
  }

  // Anula una factura completa con su nota de crédito. La orden o venta queda libre para facturarse de nuevo.
  emitirNotaCredito(tallerId, comprobanteId) {
    return enTurno(tallerId, () => this._emitirNotaCredito(tallerId, comprobanteId));
  }

  async _emitirNotaCredito(tallerId, comprobanteId) {
    const taller = await this.obtenerConfigTaller(tallerId);
    const ambiente = arcaWs.ambienteNorm(taller.arca_ambiente);
    const [[f]] = await pool.query("SELECT * FROM comprobantes_arca WHERE id = ? AND taller_id = ? LIMIT 1", [comprobanteId, tallerId]);
    if (!f) throw httpError("Comprobante no encontrado.", 404);
    const cbteTipo = NOTA_DE[f.cbte_tipo];
    if (!cbteTipo) throw httpError("Solo se puede hacer una nota de crédito de una factura.", 400);
    if (f.estado === "PRUEBA" && ambiente === "PROD") throw httpError("Esa factura es de prueba: no hace falta anularla.", 409);
    const origen = `nota:${f.id}`;
    const respuesta = ({ id, fila }) => ({ ...mapearComprobante({ ...fila, id }), anula: formatoNumero(f.pto_vta, f.cbte_nro) });
    if (!ARCA_SIMULAR) {
      const previa = await this._recuperar(tallerId, ambiente);
      if (previa?.origen === origen) return respuesta(previa);
    }
    const vigente = f.orden_id
      ? await this._buscarComprobante(tallerId, "orden_id", f.orden_id)
      : await this._buscarComprobante(tallerId, "venta_mostrador_id", f.venta_mostrador_id);
    if (Number(vigente?.id) !== Number(f.id)) throw httpError("Esa factura ya está anulada.", 409);

    const cuit = String(taller.cuit || "").replace(/\D/g, "");
    const ptoVta = Number(f.pto_vta);
    let detalle = f.detalle;
    if (typeof detalle === "string") { try { detalle = JSON.parse(detalle); } catch { detalle = null; } }
    const fila = {
      taller_id: tallerId, orden_id: f.orden_id, venta_mostrador_id: f.venta_mostrador_id, cbte_tipo: cbteTipo, pto_vta: ptoVta,
      doc_tipo: f.doc_tipo, doc_nro: f.doc_nro, importe_total: f.importe_total, importe_neto: f.importe_neto, importe_iva: f.importe_iva,
      estado: ambiente === "PROD" ? "APROBADO" : "PRUEBA",
    };
    const extra = {
      fecha_emision: hoyAR(), receptor_nombre: f.receptor_nombre, receptor_domicilio: f.receptor_domicilio,
      receptor_cond_iva: f.receptor_cond_iva || (Number(f.cbte_tipo) === 1 ? 1 : 5), detalle: normalizarDetalle(detalle, f.importe_total),
    };
    if (ARCA_SIMULAR) {
      if (ambiente === "PROD") throw httpError("El servidor está en modo de prueba: no se puede anular una factura real.", 409);
      fila.cbte_nro = await this.obtenerSiguienteNumero(tallerId, ptoVta, cbteTipo);
      fila.cae = `SIM${crypto.randomBytes(6).toString("hex").toUpperCase().slice(0, 11)}`;
      fila.cae_vto = hoyAR().replace(/-/g, "");
      return respuesta({ id: (await this._guardarComprobante(fila, extra)).insertId, fila });
    }
    // Se compara contra lo que tiene ARCA: evita anular con otro CUIT u otro ambiente que el de la factura.
    const original = await arcaWs.consultarComprobante({ ambiente, cuit, ptoVta, cbteTipo: f.cbte_tipo, cbteNro: f.cbte_nro });
    if (!original || original.cae !== String(f.cae)) {
      throw httpError("ARCA no tiene esa factura con el CUIT actual del taller, así que no se puede anular desde acá.", 409);
    }
    const asociado = { tipo: f.cbte_tipo, ptoVta, nro: f.cbte_nro, fecha: original.fecha };
    return respuesta(await this._autorizar(tallerId, { origen, ambiente, cuit, asociado }, fila, extra));
  }

  // Comprobantes de un mes (AAAA-MM), para verlos y pasárselos al contador.
  async listarMes(tallerId, mes) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(mes || ""))) throw httpError("Mes inválido (usá AAAA-MM).", 400);
    const taller = await this.obtenerConfigTaller(tallerId);
    const [rows] = await pool.query(
      `SELECT c.*, DATE_FORMAT(COALESCE(c.fecha_emision, c.created_at), '%Y-%m-%d') AS fecha,
              EXISTS (SELECT 1 FROM comprobantes_arca n
                       WHERE n.taller_id = c.taller_id AND n.id > c.id AND n.cbte_tipo IN (3, 8, 13)
                         AND (n.orden_id = c.orden_id OR n.venta_mostrador_id = c.venta_mostrador_id)) AS con_nota
         FROM comprobantes_arca c
        WHERE c.taller_id = ? AND DATE_FORMAT(COALESCE(c.fecha_emision, c.created_at), '%Y-%m') = ?
        ORDER BY c.id DESC`,
      [tallerId, mes],
    );
    const prod = arcaWs.ambienteNorm(taller.arca_ambiente) === "PROD";
    return rows.map((r) => {
      const esNota = NOTAS.includes(Number(r.cbte_tipo));
      const prueba = r.estado === "PRUEBA" || !prod || esCaeSimulado(r.cae);
      const anulada = !esNota && Boolean(Number(r.con_nota));
      return {
        ...mapearComprobante(r), fecha: r.fecha, orden_id: r.orden_id, venta_mostrador_id: r.venta_mostrador_id,
        doc_tipo: r.doc_tipo, doc_nro: r.doc_nro, cliente: r.receptor_nombre || null,
        importe_neto: Number(r.importe_neto), importe_iva: Number(r.importe_iva),
        es_nota: esNota, prueba, anulada, puede_anular: !esNota && !anulada && !(r.estado === "PRUEBA" && prod),
      };
    });
  }

  emitirComprobante(tallerId, payload = {}) {
    return enTurno(tallerId, () => this._emitirComprobante(tallerId, payload));
  }

  async _emitirComprobante(tallerId, payload) {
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
      { taller_id: tallerId, orden_id: payload.orden_id || null, venta_mostrador_id: payload.venta_mostrador_id || null, cbte_tipo: cbteTipo, pto_vta: ptoVta, cbte_nro: cbteNro, doc_tipo: docTipo, doc_nro: docNro, importe_total: importeTotal, importe_neto: importeNeto, importe_iva: importeIva, cae, cae_vto: caeVto, estado: "PRUEBA" },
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
module.exports.NOTAS = NOTAS;
module.exports.VIGENTE = VIGENTE;
