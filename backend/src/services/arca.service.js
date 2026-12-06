const crypto = require("crypto");
const pool = require("../config/db");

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

  async emitirComprobante(tallerId, payload = {}) {
    const taller = await this.obtenerConfigTaller(tallerId);

    const ptoVta = Number(payload.pto_vta || taller.pto_vta || 1);
    const cbteTipo = Number(payload.cbte_tipo || 11); // 11 = Factura C; 1 = Factura A; 6 = Factura B
    const docTipo = Number(payload.doc_tipo || 99); // 99 = Consumidor Final; 80 = CUIT; 96 = DNI
    const docNro = String(payload.doc_nro || "0").trim() || "0";

    const importeTotal = Number(payload.importe_total || 0);
    if (importeTotal <= 0) {
      const err = new Error("El importe total debe ser mayor a 0");
      err.statusCode = 400;
      throw err;
    }

    const importeNeto =
      payload.importe_neto !== undefined
        ? Number(payload.importe_neto)
        : importeTotal;
    const importeIva =
      payload.importe_iva !== undefined
        ? Number(payload.importe_iva)
        : Number((importeTotal - importeNeto).toFixed(2));

    const cbteNro = await this.obtenerSiguienteNumero(
      tallerId,
      ptoVta,
      cbteTipo,
    );

    const usarSimulacion =
      process.env.ARCA_SIMULAR === "true" ||
      !taller.arca_cert_pem ||
      !taller.arca_key_pem;

    let cae = null;
    let caeVto = null;
    const estado = "APROBADO";

    if (usarSimulacion) {
      cae = crypto.randomBytes(7).toString("hex").toUpperCase();
      const vtoDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
      caeVto = vtoDate.toISOString().slice(0, 10).replace(/-/g, "");
    } else {
      const err = new Error(
        "Conexión SOAP WSAA/WSFEv1 pendiente: configurá ARCA_SIMULAR=true para pruebas o completá la llamada a ARCA",
      );
      err.statusCode = 501;
      throw err;
    }

    const [result] = await pool.query(
      `INSERT INTO comprobantes_arca (
         taller_id, orden_id, venta_mostrador_id, cbte_tipo, pto_vta, cbte_nro,
         doc_tipo, doc_nro, importe_total, importe_neto, importe_iva, cae, cae_vto, estado
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        tallerId,
        payload.orden_id || null,
        payload.venta_mostrador_id || null,
        cbteTipo,
        ptoVta,
        cbteNro,
        docTipo,
        docNro,
        importeTotal,
        importeNeto,
        importeIva,
        cae,
        caeVto,
        estado,
      ],
    );

    return {
      id: result.insertId,
      taller_id: tallerId,
      ambiente: taller.arca_ambiente || "HOMO",
      simulado: usarSimulacion,
      pto_vta: ptoVta,
      cbte_tipo: cbteTipo,
      cbte_nro: cbteNro,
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
