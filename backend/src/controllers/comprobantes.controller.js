const facturaPdf = require("../services/factura-pdf.service");
const arcaService = require("../services/arca.service");

async function listar(req, res, next) {
  try {
    res.json({ status: "success", data: await arcaService.listarMes(req.tallerId, req.query.mes) });
  } catch (e) {
    next(e);
  }
}

async function notaCredito(req, res, next) {
  try {
    const data = await arcaService.emitirNotaCredito(req.tallerId, Number(req.params.id) || 0);
    res.status(201).json({ status: "success", message: `Nota de crédito ${data.numero} emitida.`, data });
  } catch (e) {
    next(e);
  }
}

// Descarga el PDF de una factura (solo del taller que la emitió).
async function descargarPdf(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      const e = new Error("Comprobante inválido.");
      e.statusCode = 400;
      throw e;
    }
    const { buffer, nombre } = await facturaPdf.generarPdf(req.tallerId, id);
    const disposicion = req.query.ver === "1" ? "inline" : "attachment";
    res.set({
      "Content-Type": "application/pdf",
      "Content-Length": buffer.length,
      "Content-Disposition": `${disposicion}; filename="${nombre.replace(/[^\w .-]/g, "")}"`,
      "Cache-Control": "private, no-store",
    });
    res.send(buffer);
  } catch (e) {
    next(e);
  }
}

module.exports = { listar, notaCredito, descargarPdf };
