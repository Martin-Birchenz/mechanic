// IVA: los precios del taller se cargan CON IVA incluido (precio final al cliente).
// Para un Responsable Inscripto, neto = total / (1 + alícuota) e IVA = total - neto, a centavos.
const ALICUOTA_IVA = 21;

function redondear2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function desglosarIva(total, alicuota = ALICUOTA_IVA) {
  const t = redondear2(total);
  const neto = redondear2(t / (1 + Number(alicuota) / 100));
  return { neto, iva: redondear2(t - neto), total: t };
}

// Solo el Responsable Inscripto discrimina IVA en sus comprobantes.
function discriminaIva(condicion) {
  return String(condicion || "").toUpperCase() === "RESPONSABLE_INSCRIPTO";
}

module.exports = { ALICUOTA_IVA, desglosarIva, discriminaIva };
