const facturaPdf = require("../services/factura-pdf.service");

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

module.exports = { descargarPdf };
